// Troca valores típicos pelo que o cliente informou. Cada resposta é opcional e não confiável:
// fora da faixa, é ignorada e o resultado avisa. Tudo aqui é cálculo puro, sem banco nem rede.
import { Decimal } from 'decimal.js';
import type { Alerta } from '../motor/tipos.ts';
import { parametros } from '../parametros/parametros.ts';
import type { TipoDePagamento } from '../tipos/tabelas.ts';

export type Subgrupo = 'B1' | 'B2' | 'B3';
export type PerfilDeConsumo = 'noite' | 'equilibrado' | 'dia';
export type HorasDeSol = keyof typeof parametros.telhado.horasDeSol;
// "plano" não tem fator próprio: telhado plano não tem orientação (veja fatorDoTelhado).
export type Orientacao = keyof typeof parametros.telhado.orientacao | 'plano';
export type Inclinacao = keyof typeof parametros.telhado.inclinacao;

export interface TelhadoInformado {
  horasDeSol?: HorasDeSol;
  orientacao?: Orientacao;
  inclinacao?: Inclinacao;
  tipo?: 'ceramica' | 'metalico' | 'fibrocimento' | 'laje' | 'solo';
  areaM2?: Decimal;
}

// Na ordem da conta de luz: kwh[0] é o mesMaisRecente ('AAAA-MM'), e cada posição seguinte é um mês mais antigo.
export interface HistoricoDeConsumo {
  mesMaisRecente: string;
  kwh: Decimal[];
}

// As respostas do cliente no formulário da simulação (todas opcionais).
export interface RespostasDoCliente {
  conta?: { valorReais: Decimal; consumoKwh: Decimal; iluminacaoPublicaReais?: Decimal; mesReferencia?: string };
  historicoDeConsumo?: HistoricoDeConsumo;
  perfilDeConsumo?: PerfilDeConsumo;
  telhado?: TelhadoInformado;
  solarExistente?: { protocoloEm: string };
  aumentoPrevistoKwh?: Decimal;
  pagamentoPreferido?: TipoDePagamento;
}

// O que o operador pode mudar na revisão do orçamento, sempre dentro das faixas.
export interface RevisaoDePremissas {
  performanceRatio?: Decimal;
  simultaneidade?: Decimal;
  telhado?: Pick<TelhadoInformado, 'horasDeSol' | 'orientacao' | 'inclinacao'>;
  quantidadeDeModulos?: number;
}

export type Origem = 'informado' | 'estimado' | 'revisado';

export function simultaneidadeDoPedido(subgrupo: Subgrupo, perfil: PerfilDeConsumo | undefined): Decimal {
  return parametros.simultaneidade[subgrupo][perfil ?? 'padrao'];
}

// Orientação × inclinação × horas de sol: o Atlas vale para telhado voltado ao norte, inclinado na latitude e sem sombra.
// Superfície plana não tem orientação: se qualquer das duas respostas disser "plano", vale só o fator de telhado plano,
// uma vez, em vez de somar a mesma perda duas vezes.
export function fatorDoTelhado(telhado: Pick<TelhadoInformado, 'horasDeSol' | 'orientacao' | 'inclinacao'> | undefined): Decimal {
  const fatores = parametros.telhado;
  const plano = telhado?.orientacao === 'plano' || telhado?.inclinacao === 'plano';
  const orientacao = !plano && telhado?.orientacao && telhado.orientacao !== 'plano' ? fatores.orientacao[telhado.orientacao] : 1;
  const inclinacao = plano ? fatores.inclinacao.plano : telhado?.inclinacao ? fatores.inclinacao[telhado.inclinacao] : 1;
  return new Decimal(1).times(orientacao).times(inclinacao).times(telhado?.horasDeSol ? fatores.horasDeSol[telhado.horasDeSol] : 1);
}

// Pelo menos um módulo: área muito pequena já traz o alerta de área insuficiente.
export function modulosNaArea(areaM2: Decimal | undefined): number | undefined {
  if (areaM2 === undefined) return undefined;
  return Math.max(1, areaM2.div(parametros.telhado.areaPorModuloM2).floor().toNumber());
}

// O motor junta o consumo de cada mês com o sol daquele mês, e o sol vem de janeiro a dezembro.
// Doze meses seguidos cobrem cada mês do ano uma vez só.
export function deJaneiroADezembro({ mesMaisRecente, kwh }: HistoricoDeConsumo): Decimal[] {
  const mes = Number(mesMaisRecente.slice(5, 7));
  const porMes = new Array<Decimal>(12);
  kwh.forEach((consumo, recuo) => { porMes[(((mes - 1 - recuo) % 12) + 12) % 12] = consumo; });
  return porMes;
}

// Consumo do cálculo, de janeiro a dezembro: o histórico (ou a média repetida), mais o aumento previsto.
export function consumoDoPedido(consumoMedio: Decimal, respostas: RespostasDoCliente): Decimal[] {
  const base = respostas.historicoDeConsumo ? deJaneiroADezembro(respostas.historicoDeConsumo) : Array.from({ length: 12 }, () => consumoMedio);
  return base.map((consumo) => consumo.plus(respostas.aumentoPrevistoKwh ?? 0));
}

// Tarifa efetiva = (valor − iluminação pública) ÷ kWh. Devolve a alíquota total implícita, 1 − (TE + TUSD) ÷ tarifa efetiva,
// ou null quando a conta não faz sentido (digitação errada, conta com compensação de quem já tem solar).
// Abaixo do mínimo da ligação, a distribuidora cobra o mínimo: a conta se divide por ele, e não pelo consumo.
export function aliquotaDaConta(conta: RespostasDoCliente['conta'], tarifaSemImpostos: Decimal, tarifaCalculada: Decimal, consumoMinimo: Decimal): Decimal | null {
  if (!conta) return null;
  const faixas = parametros.contaDeLuz;
  const tarifaEfetiva = conta.valorReais.minus(conta.iluminacaoPublicaReais ?? 0).div(Decimal.max(conta.consumoKwh, consumoMinimo));
  if (tarifaEfetiva.lte(0)) return null;
  const aliquota = new Decimal(1).minus(tarifaSemImpostos.div(tarifaEfetiva));
  const distancia = tarifaEfetiva.minus(tarifaCalculada).abs().div(tarifaCalculada);
  if (aliquota.lt(faixas.aliquotaImplicitaMinima) || aliquota.gt(faixas.aliquotaImplicitaMaxima) || distancia.gt(faixas.toleranciaDaTarifa)) return null;
  return aliquota;
}

export interface OrigemDasPremissas {
  performanceRatio: Origem;
  simultaneidade: Origem;
  tributos: Origem;
  telhado: Origem;
  consumoMensal: Origem;
}

export function origemDasPremissas(respostas: RespostasDoCliente, contaUsada: boolean, revisao: RevisaoDePremissas = {}): OrigemDasPremissas {
  const { telhado } = respostas;
  return {
    performanceRatio: revisao.performanceRatio ? 'revisado' : 'estimado',
    simultaneidade: revisao.simultaneidade ? 'revisado' : respostas.perfilDeConsumo ? 'informado' : 'estimado',
    tributos: contaUsada ? 'informado' : 'estimado',
    telhado: revisao.telhado ? 'revisado' : telhado?.horasDeSol || telhado?.orientacao || telhado?.inclinacao ? 'informado' : 'estimado',
    consumoMensal: respostas.historicoDeConsumo ? 'informado' : 'estimado',
  };
}

// O sistema é dimensionado para o consumo com o aumento, sem trava: não há limite oficial em percentual, e quem confere
// a nova carga é a distribuidora, no pedido de ligação. O aviso diz isso e o risco de o aumento não acontecer.
function alertaDeAumentoPrevisto(aumento: Decimal | undefined, consumoMedio: Decimal): Alerta[] {
  if (!aumento?.gt(0)) return [];
  const percentual = aumento.div(consumoMedio).times(100).toDecimalPlaces(0);
  return [{
    codigo: 'AUMENTO_DE_CONSUMO_PREVISTO',
    mensagem: `O sistema foi dimensionado para o consumo com o aumento previsto, ${percentual}% acima do consumo de hoje. `
      + `A distribuidora pode pedir a comprovação da nova carga e, se o aumento não acontecer, a energia a mais vira crédito, que vence em ${parametros.validadeDosCreditosMeses} meses.`,
  }];
}

export function alertasDasRespostas(respostas: RespostasDoCliente, contaIgnorada: boolean, consumoMedio: Decimal): Alerta[] {
  const alertas: Alerta[] = [];
  if (contaIgnorada) {
    alertas.push({ codigo: 'CONTA_FORA_DO_ESPERADO', mensagem: 'Os valores da conta informada ficaram fora do esperado para esta região: usamos a tarifa oficial com os impostos do estado.' });
  }
  if (respostas.telhado?.horasDeSol === 'menosDe4') {
    alertas.push({ codigo: 'VISITA_TECNICA_RECOMENDADA', mensagem: 'Com menos de 4 horas de sol direto, o aproveitamento do telhado precisa ser avaliado numa visita técnica.' });
  }
  // Lei 14.300, art. 26, § 2º, III: a potência acrescentada depois de 07/01/2023 sai da regra antiga. O sistema
  // simulado é sempre novo, então entra na regra atual; o que já está instalado a equipe avalia.
  if (respostas.solarExistente) {
    alertas.push({
      codigo: 'AMPLIACAO_NA_REGRA_ATUAL',
      mensagem: 'Pela Lei 14.300, a potência nova entra na regra atual, com Fio B, mesmo para quem já tem solar. O cálculo considera isso, e a equipe avalia o sistema que você já tem.',
    });
  }
  alertas.push(...alertaDeAumentoPrevisto(respostas.aumentoPrevistoKwh, consumoMedio));
  return alertas;
}
