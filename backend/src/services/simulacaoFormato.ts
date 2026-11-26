// O resultado da simulação: o completo fica gravado para a área restrita, e o visitante recebe só o resumo.
// Números arredondados só aqui, na saída (dinheiro com 2 casas, energia com 1, tarifas com 6, frações com 4).
import { Decimal } from 'decimal.js';
import { percentualFioB, type EntradaSimulacao, type ResultadoSimulacao } from '../motor/simular.ts';
import { cobrancaFioB, tarifaComImpostos, tarifaDoAno } from '../motor/tarifa.ts';
import { reaisPorKwh } from '../motor/tipos.ts';
import type { TarifaGravada } from '../repositories/tarifasRepository.ts';
import type { HistoricoDeBandeiras } from './bandeirasService.ts';
import type { LocalDoCep } from './cepService.ts';
import type { OrigemDasPremissas } from './refinamento.ts';
import type { DadosDoPedido } from './simulacaoService.ts';

export interface ContextoDaSimulacao {
  local: Pick<LocalDoCep, 'cidade' | 'uf'>;
  pedido: DadosDoPedido;
  tarifa: TarifaGravada;
  distribuidora: string;
  versaoParametros: string;
  origem: OrigemDasPremissas;
  fatorDoTelhado: Decimal;
  // O Fio B usado é o publicado pela ANEEL para a tarifa vigente (e não uma estimativa).
  fioBPublicado: boolean;
  bandeiras: HistoricoDeBandeiras;
}

const dinheiro = (valor: Decimal) => valor.toDecimalPlaces(2).toNumber();
const energia = (valor: Decimal) => valor.toDecimalPlaces(1).toNumber();
const tarifa = (valor: Decimal) => valor.toDecimalPlaces(6).toNumber();
const taxa = (valor: Decimal) => valor.toDecimalPlaces(4).toNumber();
const anos = (valor: Decimal | null) => (valor === null ? null : valor.toDecimalPlaces(1).toNumber());

function formatarPremissas(entrada: EntradaSimulacao, contexto: ContextoDaSimulacao) {
  const { premissas, tributos } = entrada;
  return {
    distribuidora: contexto.distribuidora,
    vigenciaDaTarifa: { inicio: contexto.tarifa.inicioVigencia, fim: contexto.tarifa.fimVigencia },
    tarifaSemImpostos: {
      te: tarifa(entrada.tarifa.te), tusd: tarifa(entrada.tarifa.tusd), fioB: tarifa(entrada.tarifa.fioB), adicionalBandeira: tarifa(entrada.tarifa.adicionalBandeira),
    },
    tarifaComImpostos: tarifa(tarifaComImpostos(entrada.tarifa, tributos)),
    tributos: { icms: taxa(tributos.icms), pis: taxa(tributos.pis), cofins: taxa(tributos.cofins) },
    hspMedio: Decimal.sum(...entrada.hspMensal).div(12).toDecimalPlaces(2).toNumber(),
    performanceRatio: taxa(premissas.performanceRatio),
    simultaneidade: taxa(premissas.simultaneidade),
    consumoMinimoKwh: energia(premissas.consumoMinimo),
    reajusteAnual: taxa(premissas.reajusteAnual),
    taxaDesconto: taxa(premissas.taxaDesconto),
    inicio: entrada.inicio,
    regime: entrada.regime,
    versaoParametros: contexto.versaoParametros,
    // De onde veio cada premissa: "informado" pelo cliente, "estimado" (valor típico) ou "revisado" pelo operador.
    origem: contexto.origem,
    telhado: { fator: taxa(contexto.fatorDoTelhado) },
  };
}

// Lei 14.300: quem gera paga parte do uso da rede (o Fio B) sobre a energia compensada, num percentual que sobe até 2029.
// Os valores da região só vão quando o Fio B publicado vale para a tarifa vigente. O ano e o percentual são os da
// ligação; os valores em reais são do primeiro ano inteiro, que pode cruzar dois anos civis, para não se contradizerem.
function formatarFioB(entrada: EntradaSimulacao, resultado: ResultadoSimulacao, contexto: ContextoDaSimulacao) {
  const tabela = entrada.premissas.percentualFioBPorAno;
  const ano = resultado.serieMensal[0].anoCivil;
  const percentual = percentualFioB(tabela, ano);
  const primeiroAno = resultado.serieMensal.slice(0, 12);
  const compensada = Decimal.sum(...primeiroAno.map((mes) => mes.energiaCompensada));
  // Média por kWh compensado no primeiro ano; sem nada compensado, a cobrança do ano da ligação.
  const porKwh = compensada.gt(0) ? Decimal.sum(...primeiroAno.map((mes) => mes.parcelaFioB)).div(compensada) : cobrancaFioB(entrada.tarifa, entrada.tributos, percentual);
  const piso = tarifaComImpostos(tarifaDoAno(entrada.tarifa, entrada.premissas.reajusteAnual, 1), entrada.tributos).times(entrada.premissas.consumoMinimo);
  const naConta = primeiroAno.map((mes) => fioBNaConta(mes, piso));
  return {
    distribuidora: contexto.distribuidora,
    ano,
    percentual: taxa(percentual),
    proximosAnos: Object.keys(tabela).map(Number).filter((outro) => outro > ano).sort((a, b) => a - b).map((outro) => ({ ano: outro, percentual: taxa(tabela[outro]) })),
    valorPublicado: contexto.fioBPublicado,
    cobrancaPorKwhCompensado: contexto.fioBPublicado ? tarifa(porKwh) : null,
    mediaMensalNoPrimeiroAno: contexto.fioBPublicado ? dinheiro(Decimal.sum(...naConta).div(12)) : null,
  };
}

function consumoFaturadoMedio(entrada: EntradaSimulacao): Decimal {
  return Decimal.sum(...entrada.consumoMensal.map((consumo) => Decimal.max(consumo, entrada.premissas.consumoMinimo))).div(12);
}

// No mês em que a conta fica no custo de disponibilidade, cobra-se só ele (REN 1.000, art. 655-I): o Fio B não entra.
// A comparação é em centavos: a divisão que limita a compensação pode deixar a fatura 1e-18 acima do piso.
export function fioBNaConta(mes: { faturaComSolar: Decimal; parcelaFioB: Decimal }, piso: Decimal): Decimal {
  return mes.faturaComSolar.toDecimalPlaces(2).gt(piso.toDecimalPlaces(2)) ? mes.parcelaFioB : new Decimal(0);
}

// Bandeira tarifária: adicional da ANEEL nos meses em que gerar energia fica mais caro. O cálculo usa a média dos
// últimos 12 meses; aqui vão esses meses e quanto a média pesa hoje na conta sem solar.
function formatarBandeira(entrada: EntradaSimulacao, contexto: ContextoDaSimulacao) {
  const { meses } = contexto.bandeiras;
  if (meses.length === 0) return null;
  const zero = reaisPorKwh(0);
  const adicionalComImpostos = tarifaComImpostos({ te: zero, tusd: zero, fioB: zero, adicionalBandeira: entrada.tarifa.adicionalBandeira }, entrada.tributos);
  return {
    maisRecente: { mes: meses[0].mes, nome: meses[0].nome },
    // Do mais antigo para o mais recente, como numa linha do tempo.
    ultimosMeses: meses.map(({ mes, nome }) => ({ mes, nome })).reverse(),
    adicionalMedioPorKwh: tarifa(adicionalComImpostos),
    // Sobre o consumo que a conta sem solar fatura: com o aumento previsto e, no mês abaixo do mínimo, o mínimo.
    mediaMensalSemSolar: dinheiro(adicionalComImpostos.times(consumoFaturadoMedio(entrada))),
  };
}

export function formatarSimulacao(entrada: EntradaSimulacao, resultado: ResultadoSimulacao, contexto: ContextoDaSimulacao) {
  const { dimensionamento, indicadores } = resultado;
  return {
    // A distribuidora fica aqui, e não só no bloco do Fio B, para a tela do local não depender dele.
    local: { cidade: contexto.local.cidade, uf: contexto.local.uf, distribuidora: contexto.distribuidora },
    pedido: { tipoLigacao: contexto.pedido.tipoLigacao, subgrupo: contexto.pedido.subgrupo, consumoMedioKwh: energia(contexto.pedido.consumoMedioKwh) },
    dimensionamento: {
      numeroModulos: dimensionamento.numeroModulos,
      potenciaModuloW: entrada.modulo.potenciaW.toNumber(),
      kwpInstalado: dimensionamento.kwpInstalado.toDecimalPlaces(2).toNumber(),
      inversorKw: dimensionamento.inversorKw?.toNumber() ?? null,
    },
    investimentoEstimado: { valor: dinheiro(entrada.investimento), aviso: 'Valor estimado; o valor final vem na proposta.' },
    // Geração do primeiro ano ÷ consumo do ano: abaixo de 1 com a área limitando o sistema ou com o mínimo da ligação.
    coberturaAlcancada: taxa(resultado.resumoAnual[0].geracao.div(Decimal.sum(...entrada.consumoMensal))),
    indicadores: {
      economiaPrimeiroAno: dinheiro(indicadores.economiaPrimeiroAno),
      economiaMensalMedia: dinheiro(indicadores.economiaPrimeiroAno.div(12)),
      economiaTotal: dinheiro(indicadores.economiaTotal),
      vpl: dinheiro(indicadores.vpl),
      tir: indicadores.tir === null ? null : taxa(indicadores.tir),
      paybackSimplesAnos: anos(indicadores.paybackSimplesAnos),
      paybackDescontadoAnos: anos(indicadores.paybackDescontadoAnos),
    },
    // Os 12 primeiros meses, para o gráfico de consumo × geração e a comparação das faturas.
    primeiroAno: resultado.serieMensal.slice(0, 12).map((mes) => ({
      anoCivil: mes.anoCivil, mes: mes.mes, consumoKwh: energia(mes.consumo), geracaoKwh: energia(mes.geracao),
      faturaSemSolar: dinheiro(mes.faturaSemSolar), faturaComSolar: dinheiro(mes.faturaComSolar), economia: dinheiro(mes.economia),
    })),
    resumoAnual: resultado.resumoAnual.map((ano) => ({
      ano: ano.ano, geracaoKwh: energia(ano.geracao), economia: dinheiro(ano.economia),
      fluxoDeCaixa: dinheiro(ano.fluxoDeCaixa), fluxoAcumulado: dinheiro(ano.fluxoAcumulado),
    })),
    premissas: formatarPremissas(entrada, contexto),
    fioB: formatarFioB(entrada, resultado, contexto),
    bandeira: formatarBandeira(entrada, contexto),
    alertas: resultado.alertas,
  };
}

export type SimulacaoFormatada = ReturnType<typeof formatarSimulacao>;

// Os que interessam a quem simula; os técnicos (inversor) e os de dados de referência ficam na área restrita.
// Créditos vencidos também: quem escolhe o tamanho do sistema é o simulador, e a sobra vem de arredondar os módulos.
const ALERTAS_DO_CLIENTE = new Set([
  'CONSUMO_ABAIXO_DO_MINIMO', 'TIR_NAO_CALCULAVEL', 'CONTA_FORA_DO_ESPERADO', 'AREA_INSUFICIENTE', 'VISITA_TECNICA_RECOMENDADA', 'AUMENTO_DE_CONSUMO_PREVISTO',
  'ACIMA_DA_MICROGERACAO', 'AMPLIACAO_NA_REGRA_ATUAL', 'LIMITADO_PELO_MINIMO',
]);

// O que o visitante vê: economia, retorno, investimento estimado, como pagar, o Fio B da região e a bandeira.
// Premissas, tarifas, indicadores financeiros e alertas técnicos ficam no resultado completo.
export function resumoParaOCliente(simulacao: SimulacaoFormatada) {
  const { local, pedido, dimensionamento, investimentoEstimado, coberturaAlcancada, indicadores, primeiroAno, resumoAnual, fioB, bandeira, alertas } = simulacao;
  return {
    local,
    pedido,
    dimensionamento: { numeroModulos: dimensionamento.numeroModulos, kwpInstalado: dimensionamento.kwpInstalado },
    investimentoEstimado,
    coberturaAlcancada,
    indicadores: {
      economiaPrimeiroAno: indicadores.economiaPrimeiroAno, economiaMensalMedia: indicadores.economiaMensalMedia,
      economiaTotal: indicadores.economiaTotal, paybackSimplesAnos: indicadores.paybackSimplesAnos,
    },
    primeiroAno,
    resumoAnual: resumoAnual.map(({ ano, economia, fluxoAcumulado }) => ({ ano, economia, fluxoAcumulado })),
    fioB,
    bandeira,
    alertas: alertas.filter((alerta) => ALERTAS_DO_CLIENTE.has(alerta.codigo)),
  };
}
