// Cálculo do orçamento: a lista de itens (módulos, inversores, materiais, serviços e mão de obra), os ajustes do
// operador, as condições de pagamento e o snapshot. Preço = Σ (preço × quantidade) × (1 + margem) + ajustes, sempre aqui.
import { Decimal } from 'decimal.js';
import { parcelaPrice } from '../motor/financeiro.ts';
import { simular, type EntradaSimulacao, type ResultadoSimulacao } from '../motor/simular.ts';
import type { Alerta } from '../motor/tipos.ts';
import { ErroHttp } from '../middlewares/erros.ts';
import { parametros } from '../parametros/parametros.ts';
import type { ClienteResumo } from '../repositories/clientesRepository.ts';
import type { EquipamentoDoCatalogo } from '../repositories/equipamentosRepository.ts';
import type { AjusteGravado, CondicaoGravada, EstadoDoRascunho, ItemDoRascunho, NovoItem, PropostaCalculada } from '../repositories/propostasRepository.ts';
import type { SimulacaoGravada } from '../repositories/simulacoesRepository.ts';
import type { MaoDeObraNoOrcamento } from '../tipos/tabelas.ts';
import { somarDias } from '../utils/datas.ts';
import { ehDeGeracao } from './equipamentosDeGeracao.ts';
import { arredondarQuantidade, comporKit, quantidadePelaBase, type BaseDeQuantidade, type KitCompleto } from './kitsService.ts';
import { alertasDasRespostas, fatorDoTelhado, origemDasPremissas, type RevisaoDePremissas } from './refinamento.ts';
import { formatarSimulacao, type SimulacaoFormatada } from './simulacaoFormato.ts';
import {
  alertasDasReferencias, dimensionarPedido, fioBPublicado, montarEntrada, tributosDoPedido, type DadosDoPedido, type DistribuidoraEscolhida, type Referencias,
} from './simulacaoService.ts';

export interface ContextoDaProposta {
  simulacao: SimulacaoGravada;
  cliente: ClienteResumo;
  pedido: DadosDoPedido & { distribuidora: DistribuidoraEscolhida };
  referencias: Referencias;
  hoje: string;
  // O departamento de cada categoria do mercadológico, para o documento agrupar os itens.
  departamentos: Map<number, string>;
}

interface ItemCalculado {
  item: ItemDoRascunho;
  quantidade: Decimal;
  custo: Decimal;
}

// O sistema que a lista descreve: é o que o motor simula.
interface SistemaDaLista {
  numeroModulos: number;
  kwpInstalado: Decimal;
  potenciaMediaW: Decimal;
  degradacaoAnual: Decimal;
  inversorKw: Decimal;
  custoDosInversores: Decimal;
  modelosDeModulo: number;
}

const dinheiro = (valor: Decimal) => valor.toDecimalPlaces(2).toNumber();
const somar = (valores: Decimal[]) => Decimal.sum(new Decimal(0), ...valores);

// A revisão fica gravada em JSON nas escolhas da proposta.
export function lerRevisao(gravada: Record<string, unknown> | undefined): RevisaoDePremissas {
  const { performanceRatio, simultaneidade, telhado } = (gravada ?? {}) as Record<string, number | undefined> & { telhado?: RevisaoDePremissas['telhado'] };
  return {
    ...(performanceRatio !== undefined && { performanceRatio: new Decimal(String(performanceRatio)) }),
    ...(simultaneidade !== undefined && { simultaneidade: new Decimal(String(simultaneidade)) }),
    ...(telhado !== undefined && { telhado }),
  };
}

// A lista inicial a partir do kit: o módulo, o inversor que o dimensionamento escolhe entre os do kit e os demais
// itens com a regra. As quantidades saem da regra a cada cálculo.
export function itensDoKit(contexto: ContextoDaProposta, kit: KitCompleto, revisao: RevisaoDePremissas): NovoItem[] {
  const inversoresKw = kit.inversores.map(({ potenciaW }) => potenciaW.div(1000));
  const { inversor } = comporKit(kit, dimensionarPedido(contexto.pedido, contexto.referencias, contexto.hoje, kit.modulo.potenciaW, inversoresKw, revisao));
  const peloDimensionamento = (equipamentoId: number): NovoItem => ({ equipamentoId, origem: 'kit', base: 'dimensionamento', fator: new Decimal(1), quantidade: null });
  return [
    peloDimensionamento(kit.modulo.id), peloDimensionamento(inversor.id),
    ...kit.outros.map(({ equipamento, base, fator }): NovoItem => ({ equipamentoId: equipamento.id, origem: 'kit', base, fator, quantidade: null })),
  ];
}

function conferirProdutosAtivos(itens: ItemDoRascunho[]): void {
  const inativo = itens.find(({ equipamento }) => !equipamento.ativo);
  if (inativo) {
    const mensagem = `${inativo.equipamento.nome} está inativo no cadastro: troque-o ou retire-o do orçamento.`;
    throw new ErroHttp(400, 'EQUIPAMENTO_INVALIDO', mensagem, { itens: mensagem });
  }
}

// O módulo que veio do kit acompanha o dimensionamento (consumo, telhado e revisão), como se fosse o único; o inversor do kit vai um só.
function quantidadeDeGeracao(contexto: ContextoDaProposta, item: ItemDoRascunho, revisao: RevisaoDePremissas): Decimal {
  if (item.origem === 'manual' || !item.equipamento.potenciaW) return item.quantidade ?? new Decimal(0);
  if (item.equipamento.tipo === 'inversor') return new Decimal(1);
  return new Decimal(dimensionarPedido(contexto.pedido, contexto.referencias, contexto.hoje, item.equipamento.potenciaW, [], revisao).numeroModulos);
}

const ehModulo = (equipamento: EquipamentoDoCatalogo) => equipamento.tipo === 'modulo';
const ehInversor = (equipamento: EquipamentoDoCatalogo) => equipamento.tipo === 'inversor';
const potenciaDoItem = ({ item, quantidade }: ItemCalculado) => (item.equipamento.potenciaW ?? new Decimal(0)).times(quantidade);

function comQuantidade(item: ItemDoRascunho, quantidade: Decimal): ItemCalculado {
  return { item, quantidade, custo: item.equipamento.preco.times(quantidade).toDecimalPlaces(2) };
}

// Módulos e inversores primeiro, porque os outros itens do kit se medem por eles.
function calcularItens(contexto: ContextoDaProposta, itens: ItemDoRascunho[], revisao: RevisaoDePremissas): ItemCalculado[] {
  const geracao = new Map(itens.filter(({ equipamento }) => ehDeGeracao(equipamento))
    .map((item) => [item.id, comQuantidade(item, quantidadeDeGeracao(contexto, item, revisao))]));
  const calculados = [...geracao.values()];
  const modulos = calculados.filter(({ item }) => ehModulo(item.equipamento));
  const base = {
    numeroModulos: somar(modulos.map(({ quantidade }) => quantidade)).toNumber(),
    kwpInstalado: somar(modulos.map(potenciaDoItem)).div(1000),
    numeroInversores: somar(calculados.filter(({ item }) => ehInversor(item.equipamento)).map(({ quantidade }) => quantidade)),
  };
  return itens.map((item) => geracao.get(item.id) ?? comQuantidade(item, item.origem === 'manual' && item.quantidade
    ? item.quantidade
    : arredondarQuantidade(quantidadePelaBase(item.base as BaseDeQuantidade, item.fator ?? new Decimal(1), base), item.equipamento)));
}

// Sem módulo ou sem inversor não há o que simular. Com modelos diferentes, a potência média e a degradação ponderada
// pela potência dão ao motor a mesma potência total da lista.
function sistemaDaLista(itens: ItemCalculado[]): SistemaDaLista {
  const modulos = itens.filter(({ item, quantidade }) => ehModulo(item.equipamento) && quantidade.gt(0));
  const inversores = itens.filter(({ item, quantidade }) => ehInversor(item.equipamento) && quantidade.gt(0));
  if (modulos.length === 0 || inversores.length === 0) throw new ErroHttp(409, 'ITEM_OBRIGATORIO', 'O orçamento precisa de pelo menos um módulo e um inversor.');
  const potenciaW = somar(modulos.map(potenciaDoItem));
  const numeroModulos = somar(modulos.map(({ quantidade }) => quantidade));
  const degradacao = (calculado: ItemCalculado) => (calculado.item.equipamento.degradacaoAnual ?? parametros.degradacaoAnualPadrao).times(potenciaDoItem(calculado));
  return {
    numeroModulos: numeroModulos.toNumber(),
    kwpInstalado: potenciaW.div(1000),
    potenciaMediaW: potenciaW.div(numeroModulos),
    degradacaoAnual: somar(modulos.map(degradacao)).div(potenciaW),
    inversorKw: somar(inversores.map(potenciaDoItem)).div(1000),
    custoDosInversores: somar(inversores.map(({ custo }) => custo)),
    modelosDeModulo: new Set(modulos.map(({ item }) => item.equipamento.id)).size,
  };
}

function precificar(itens: ItemCalculado[], margem: Decimal) {
  const subtotal = somar(itens.map(({ custo }) => custo));
  const calculado = subtotal.times(margem.plus(1)).toDecimalPlaces(2);
  return { subtotal, calculado, margem: calculado.minus(subtotal) };
}

// Percentual vale sobre o preço calculado. Descontos acima do limite do painel exigem justificativa.
function aplicarAjustes(calculado: Decimal, ajustes: AjusteGravado[], limiteDesconto: Decimal) {
  const itens = ajustes.map((ajuste) => {
    const valor = (ajuste.modo === 'percentual' ? calculado.times(ajuste.valor) : ajuste.valor).toDecimalPlaces(2);
    return { ...ajuste, valorEmReais: ajuste.tipo === 'desconto' ? valor.neg() : valor };
  });
  const descontos = itens.filter((item) => item.tipo === 'desconto');
  const totalDeDescontos = descontos.reduce((total, item) => total.plus(item.valorEmReais.abs()), new Decimal(0));
  if (totalDeDescontos.gt(calculado.times(limiteDesconto)) && !descontos.some((item) => item.justificativa)) {
    throw new ErroHttp(400, 'JUSTIFICATIVA_OBRIGATORIA', `Desconto acima de ${limiteDesconto.times(100).toString().replace('.', ',')}% precisa de justificativa.`, { justificativa: 'Explique o motivo do desconto.' });
  }
  const total = itens.reduce((soma, item) => soma.plus(item.valorEmReais), new Decimal(0));
  const valorFinal = calculado.plus(total);
  if (valorFinal.lte(0)) throw new ErroHttp(400, 'VALOR_FINAL_INVALIDO', 'Os ajustes deixariam o orçamento sem valor a pagar.');
  return { itens, total, valorFinal };
}

// O que o cliente vê de cada item, conforme a gestão escolheu mostrar a mão de obra: como item (cada item com a margem),
// embutida nos itens (o valor calculado, com a mão de obra, é rateado pelo custo de cada item) ou só no total (sem valor por item).
function itensDoDocumento(itens: ItemCalculado[], modo: MaoDeObraNoOrcamento, calculado: Decimal, contexto: ContextoDaProposta) {
  const visiveis = modo === 'item' ? itens : itens.filter(({ item }) => item.equipamento.tipo !== 'mao_de_obra');
  const valores = ratear(visiveis.map(({ custo }) => custo), calculado);
  return visiveis.map(({ item, quantidade }, indice) => ({
    departamento: departamentoDo(item.equipamento, contexto), nome: item.equipamento.nome, unidade: item.equipamento.unidade, quantidade: quantidade.toNumber(),
    valor: modo === 'no_total' ? null : dinheiro(valores[indice]),
  }));
}

// Reparte o total na proporção dos custos. Os centavos que o arredondamento deixa de fora vão para o item de maior valor,
// para a soma do documento bater com o preço calculado.
function ratear(custos: Decimal[], total: Decimal): Decimal[] {
  const base = somar(custos);
  const valores = custos.map((custo) => custo.times(total).div(base).toDecimalPlaces(2));
  const maior = valores.reduce((escolhido, valor, indice) => (valor.gt(valores[escolhido]) ? indice : escolhido), 0);
  valores[maior] = valores[maior].plus(total.minus(somar(valores)));
  return valores;
}

function departamentoDo(equipamento: EquipamentoDoCatalogo, contexto: ContextoDaProposta): string {
  return contexto.departamentos.get(equipamento.categoriaId) ?? 'Outros';
}

// Para a equipe: o custo de cada item, a origem e a regra. Nunca vai ao cliente.
function comoItemDoSnapshot({ item, quantidade, custo }: ItemCalculado, contexto: ContextoDaProposta) {
  const { equipamento } = item;
  return {
    id: item.id, equipamentoId: equipamento.id, codigo: equipamento.codigo, nome: equipamento.nome, tipo: equipamento.tipo, unidade: equipamento.unidade,
    fracionavel: equipamento.fracionavel, departamento: departamentoDo(equipamento, contexto), origem: item.origem, base: item.base, fator: item.fator?.toNumber() ?? null,
    quantidade: quantidade.toNumber(), precoUnitario: dinheiro(equipamento.preco), custo: dinheiro(custo),
  };
}

// Vale para a condição gravada e para a que está entrando: o valor final pode ter mudado.
function calcularCondicao(condicao: CondicaoGravada, valorFinal: Decimal, economiaMensal: Decimal) {
  const base = { id: condicao.id, formaPagamentoId: condicao.formaPagamentoId, nome: condicao.nome, tipo: condicao.tipo, taxaMensal: condicao.taxaMensal.toNumber(), parcelas: condicao.parcelas, carenciaDias: condicao.carenciaDias };
  if (condicao.tipo === 'avista') {
    const total = valorFinal.times(new Decimal(1).minus(condicao.descontoAvista)).toDecimalPlaces(2);
    return { ...base, entrada: 0, valorParcela: total.toNumber(), valorTotal: total.toNumber(), economiaMensalMenosParcela: null };
  }
  const minima = valorFinal.times(condicao.entradaMinima).toDecimalPlaces(2);
  const entrada = condicao.entrada ?? minima;
  if (entrada.lt(minima) || entrada.gte(valorFinal)) {
    throw new ErroHttp(400, 'ENTRADA_INVALIDA', 'Dados inválidos. Confira os campos.', { entrada: `A entrada de ${condicao.nome} precisa ficar entre R$ ${minima.toFixed(2)} e o valor final.` });
  }
  const parcela = parcelaPrice(valorFinal.minus(entrada), condicao.taxaMensal, condicao.parcelas, condicao.carenciaDias / 30).toDecimalPlaces(2);
  return {
    ...base, entrada: dinheiro(entrada), valorParcela: parcela.toNumber(), valorTotal: dinheiro(entrada.plus(parcela.times(condicao.parcelas))),
    economiaMensalMenosParcela: dinheiro(economiaMensal.minus(parcela)),
  };
}

// O que o simulador mostrou ao cliente, para comparar com o valor final na impressão.
function estimadoPeloSimulador(simulacao: SimulacaoGravada) {
  const { investimentoEstimado, indicadores, dimensionamento } = simulacao.resultado as SimulacaoFormatada;
  return {
    investimento: investimentoEstimado?.valor ?? null, economiaMensalMedia: indicadores?.economiaMensalMedia ?? null,
    paybackSimplesAnos: indicadores?.paybackSimplesAnos ?? null, kwpInstalado: dimensionamento?.kwpInstalado ?? null,
  };
}

// Avisos que não bloqueiam: o operador confirma e o orçamento segue marcado com eles.
function alertasDaLista(sistema: SistemaDaLista, entrada: EntradaSimulacao, resultado: ResultadoSimulacao): Alerta[] {
  const alertas: Alerta[] = [];
  if (sistema.modelosDeModulo > 1) {
    alertas.push({ codigo: 'MODULOS_DIFERENTES', mensagem: `O orçamento tem ${sistema.modelosDeModulo} modelos de módulo: confira se o inversor aceita a mistura.` });
  }
  // A referência é o que a conta consegue compensar: com o mínimo da ligação, ela fica abaixo do consumo de propósito.
  const compensavel = resultado.dimensionamento.consumoCompensavelAnual;
  const cobertura = resultado.resumoAnual[0].geracao.div(compensavel.gt(0) ? compensavel : somar(entrada.consumoMensal));
  const percentual = cobertura.times(100).toDecimalPlaces(0).toString();
  const { geracaoAcimaDoConsumo, geracaoAbaixoDoConsumo } = parametros.avisosDoOrcamento;
  if (cobertura.gt(geracaoAcimaDoConsumo)) {
    alertas.push({ codigo: 'GERACAO_ACIMA_DO_CONSUMO', mensagem: `A geração do primeiro ano chega a ${percentual}% do que a conta consegue compensar: o excedente vira crédito, que vence em ${parametros.validadeDosCreditosMeses} meses.` });
  }
  if (cobertura.lt(geracaoAbaixoDoConsumo)) {
    alertas.push({ codigo: 'GERACAO_ABAIXO_DO_CONSUMO', mensagem: `A geração do primeiro ano cobre ${percentual}% do que a conta consegue compensar.` });
  }
  return alertas;
}

// O motor roda com o sistema da lista e o valor final como investimento: payback e TIR refletem o preço real, e a
// troca do inversor custa os inversores da lista.
function simularOrcamento(contexto: ContextoDaProposta, sistema: SistemaDaLista, valorFinal: Decimal, revisao: RevisaoDePremissas) {
  const { pedido, referencias, hoje } = contexto;
  const entrada = montarEntrada(pedido, referencias, hoje, {
    modulo: { potenciaW: sistema.potenciaMediaW, degradacaoAnual: sistema.degradacaoAnual },
    inversoresKw: [sistema.inversorKw],
    investimento: valorFinal,
    custoDaTrocaDoInversor: sistema.custoDosInversores,
  }, { ...revisao, quantidadeDeModulos: sistema.numeroModulos });
  const resultado = simular(entrada);
  const { contaUsada, contaIgnorada } = tributosDoPedido(pedido, referencias);
  const origem = origemDasPremissas(pedido, contaUsada, revisao);
  resultado.alertas.push(
    ...alertasDasReferencias(referencias, hoje, origem), ...alertasDasRespostas(pedido, contaIgnorada, pedido.consumoMedioKwh), ...alertasDaLista(sistema, entrada, resultado),
  );
  const { local } = contexto.simulacao.resultado as SimulacaoFormatada;
  const formatada = formatarSimulacao(entrada, resultado, {
    local, pedido, tarifa: referencias.tarifa, distribuidora: pedido.distribuidora.sigla, versaoParametros: parametros.versao, origem,
    fatorDoTelhado: fatorDoTelhado({ ...pedido.telhado, ...revisao.telhado }), fioBPublicado: fioBPublicado(referencias, hoje),
    bandeiras: referencias.bandeiras,
  });
  return { entrada, resultado, formatada };
}

// Monta tudo o que o orçamento mostra. Roda a cada alteração do rascunho e no envio; o snapshot resultante é o que fica gravado.
export function montarOrcamento(contexto: ContextoDaProposta, estado: EstadoDoRascunho): PropostaCalculada {
  conferirProdutosAtivos(estado.itens);
  const revisao = lerRevisao(estado.escolhas.revisao);
  const { configuracao } = contexto.referencias;
  const itens = calcularItens(contexto, estado.itens, revisao);
  const sistema = sistemaDaLista(itens);
  const preco = precificar(itens, configuracao.margem);
  const { itens: ajustes, total, valorFinal } = aplicarAjustes(preco.calculado, estado.ajustes, configuracao.limiteDesconto);
  const { entrada, resultado, formatada } = simularOrcamento(contexto, sistema, valorFinal, revisao);
  // A estimativa é da simulação pública: aqui vale o valor final. Com modelos diferentes, não há uma potência de módulo só.
  const { investimentoEstimado: _estimativa, dimensionamento, ...simulacaoDoOrcamento } = formatada;
  const { cliente } = contexto;
  const modo = configuracao.maoDeObraNoOrcamento;
  return {
    investimento: valorFinal,
    validaAte: somarDias(contexto.hoje, configuracao.validadeDias),
    snapshot: {
      cliente: { nome: cliente.nome, email: cliente.email, telefone: cliente.telefone, cep: cliente.cep },
      itens: itens.map((item) => comoItemDoSnapshot(item, contexto)),
      documento: { maoDeObra: modo, mostraValores: modo !== 'no_total', itens: itensDoDocumento(itens, modo, preco.calculado, contexto) },
      precos: { subtotal: dinheiro(preco.subtotal), margem: dinheiro(preco.margem), calculado: dinheiro(preco.calculado), ajustes: dinheiro(total), investimento: dinheiro(valorFinal) },
      ajustes: ajustes.map(({ valor, valorEmReais, ...item }) => ({ ...item, valor: valor.toNumber(), valorEmReais: dinheiro(valorEmReais) })),
      condicoes: estado.condicoes.map((condicao) => calcularCondicao(condicao, valorFinal, resultado.indicadores.economiaPrimeiroAno.div(12))),
      revisao: estado.escolhas.revisao ?? null,
      estimadoPeloSimulador: estimadoPeloSimulador(contexto.simulacao),
      configuracaoUsada: {
        margem: configuracao.margem.toNumber(), maoDeObraNoOrcamento: modo, validadeDias: configuracao.validadeDias, limiteDesconto: configuracao.limiteDesconto.toNumber(),
      },
      ...simulacaoDoOrcamento,
      dimensionamento: { ...dimensionamento, potenciaModuloW: sistema.modelosDeModulo === 1 ? dimensionamento.potenciaModuloW : null },
      emitidaEm: contexto.hoje,
      entradaDoMotor: entrada,
    },
  };
}
