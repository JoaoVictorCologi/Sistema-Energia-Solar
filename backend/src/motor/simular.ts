// Junta as etapas: dimensiona uma vez e percorre os meses em ordem, porque os créditos de um mês
// mudam a fatura dos seguintes. Só no fim os meses viram anos e indicadores.
import { Decimal } from 'decimal.js';
import { dimensionar, type Dimensionamento } from './dimensionamento.ts';
import { calcularIndicadores, type Indicadores } from './financeiro.ts';
import { faturarMes, type LoteDeCredito, type RegimeGd, type ResultadoMes } from './faturamento.ts';
import { diasDoMes, geracaoMensal } from './geracao.ts';
import { cobrancaFioB, tarifaComImpostos, tarifaDoAno, type TarifaSemImpostos, type Tributos } from './tarifa.ts';
import { fracao, kwh, reais, type Alerta, type Fracao, type Kwh, type Reais, type ReaisPorKwh } from './tipos.ts';

export interface PremissasDaSimulacao {
  performanceRatio: Fracao;
  simultaneidade: Fracao;
  coberturaAlvo: Fracao;
  numeroMaximoDeModulos?: number;
  numeroFixoDeModulos?: number;
  // Custo de disponibilidade da ligação (30, 50 ou 100 kWh).
  consumoMinimo: Kwh;
  // Lei 14.300, art. 27, por ano civil. Depois do último ano da tabela vale o último; antes do primeiro, zero.
  percentualFioBPorAno: Record<number, Fracao>;
  validadeDosCreditosMeses: number;
  reajusteAnual: Fracao;
  taxaDesconto: Fracao;
  horizonteAnos: number;
  // Fração do investimento por ano, corrigida pelo reajuste.
  operacaoManutencaoAnual: Fracao;
  trocaDoInversor: { ano: number; custo: Reais } | null;
}

export interface EntradaSimulacao {
  // 12 valores, de janeiro a dezembro.
  consumoMensal: Kwh[];
  hspMensal: Decimal[];
  tarifa: TarifaSemImpostos;
  tributos: Tributos;
  modulo: { potenciaW: Decimal; degradacaoAnual: Fracao };
  inversoresKw: Decimal[];
  investimento: Reais;
  // Mês da conexão prevista (1 a 12).
  inicio: { ano: number; mes: number };
  regime: RegimeGd;
  premissas: PremissasDaSimulacao;
}

export interface MesSimulado extends ResultadoMes {
  // Ano da simulação (1 a 25); anoCivil e mes são do calendário.
  ano: number;
  anoCivil: number;
  mes: number;
  consumo: Kwh;
}

export interface AnoSimulado {
  ano: number;
  geracao: Kwh;
  economia: Reais;
  operacaoManutencao: Reais;
  trocaDoInversor: Reais;
  fluxoDeCaixa: Reais;
  fluxoAcumulado: Reais;
}

export interface ResultadoSimulacao {
  dimensionamento: Dimensionamento;
  serieMensal: MesSimulado[];
  resumoAnual: AnoSimulado[];
  indicadores: Indicadores & { economiaPrimeiroAno: Reais; economiaTotal: Reais };
  alertas: Alerta[];
}

// Arredondar os módulos para cima já gera alguma sobra de energia: só avisa quando vence mais de 1% da geração.
const LIMITE_DE_CREDITOS_VENCIDOS = new Decimal('0.01');

export function percentualFioB(tabela: Record<number, Fracao>, anoCivil: number): Fracao {
  const anos = Object.keys(tabela).map(Number).sort((a, b) => a - b);
  const anoDaTabela = anos.filter((ano) => ano <= anoCivil).at(-1);
  return anoDaTabela === undefined ? fracao(0) : tabela[anoDaTabela];
}

// Tarifa e Fio B só mudam com o ano da simulação (reajuste) e o ano civil (percentual): calcula uma vez por par.
function criarTabelaDePrecos(entrada: EntradaSimulacao): (ano: number, anoCivil: number) => { tarifaCheia: ReaisPorKwh; cobrancaFioB: ReaisPorKwh } {
  const precos = new Map<string, { tarifaCheia: ReaisPorKwh; cobrancaFioB: ReaisPorKwh }>();
  return (ano, anoCivil) => {
    const chave = `${ano}-${anoCivil}`;
    if (!precos.has(chave)) {
      const tarifa = tarifaDoAno(entrada.tarifa, entrada.premissas.reajusteAnual, ano);
      precos.set(chave, {
        tarifaCheia: tarifaComImpostos(tarifa, entrada.tributos),
        cobrancaFioB: cobrancaFioB(tarifa, entrada.tributos, percentualFioB(entrada.premissas.percentualFioBPorAno, anoCivil)),
      });
    }
    return precos.get(chave)!;
  };
}

// A regra antiga vale até 31/12/2045 (Lei 14.300, art. 26); depois, a unidade paga o Fio B como as demais.
const ULTIMO_ANO_DA_GD_I = 2045;

// O mês da simulação no calendário: o ano da simulação define o reajuste, e o ano civil, o percentual de Fio B.
function calendarioDoMes(entrada: EntradaSimulacao, indice: number) {
  const mesesDesdeJaneiro = entrada.inicio.mes - 1 + indice;
  return { ano: Math.floor(indice / 12) + 1, anoCivil: entrada.inicio.ano + Math.floor(mesesDesdeJaneiro / 12), mes: (mesesDesdeJaneiro % 12) + 1 };
}

function regimeDoMes(entrada: EntradaSimulacao, anoCivil: number): RegimeGd {
  return entrada.regime === 'GD_I' && anoCivil > ULTIMO_ANO_DA_GD_I ? 'GD_II' : entrada.regime;
}

// Fio B cobrado ÷ tarifa cheia, na média dos 12 primeiros meses: o primeiro ano pode cruzar dois anos civis, e a
// média evita um salto no dimensionamento entre 31/12 e 01/01. Sai da mesma tabela de preços da fatura.
function fracaoMediaDoFioB(entrada: EntradaSimulacao): Fracao {
  const precosDoAno = criarTabelaDePrecos(entrada);
  const fracoes = Array.from({ length: 12 }, (_, indice) => {
    const { ano, anoCivil } = calendarioDoMes(entrada, indice);
    if (regimeDoMes(entrada, anoCivil) === 'GD_I') return new Decimal(0);
    const { tarifaCheia, cobrancaFioB } = precosDoAno(ano, anoCivil);
    return cobrancaFioB.div(tarifaCheia);
  });
  return fracao(Decimal.sum(...fracoes).div(12));
}

// Dimensiona com as premissas da simulação. Quem só precisa do tamanho do sistema (o kit do simulador e o do
// orçamento) usa esta mesma função, para o número de módulos nunca divergir do que a simulação calcula.
export function dimensionarSimulacao(entrada: EntradaSimulacao): Dimensionamento {
  const { premissas } = entrada;
  return dimensionar({
    consumoMensal: entrada.consumoMensal, hspMensal: entrada.hspMensal, performanceRatio: premissas.performanceRatio,
    coberturaAlvo: premissas.coberturaAlvo, potenciaModuloW: entrada.modulo.potenciaW, inversoresKw: entrada.inversoresKw,
    consumoMinimo: premissas.consumoMinimo, simultaneidade: premissas.simultaneidade, fracaoDoFioB: fracaoMediaDoFioB(entrada),
    numeroMaximoDeModulos: premissas.numeroMaximoDeModulos, numeroFixoDeModulos: premissas.numeroFixoDeModulos,
  });
}

// O ano da simulação conta a partir da conexão e define o reajuste; o ano civil define o percentual de Fio B e os dias do mês.
function simularMeses(entrada: EntradaSimulacao, dimensionamento: Dimensionamento): MesSimulado[] {
  const { premissas } = entrada;
  const precosDoAno = criarTabelaDePrecos(entrada);
  const meses: MesSimulado[] = [];
  let creditos: LoteDeCredito[] = [];

  for (let indice = 0; indice < premissas.horizonteAnos * 12; indice++) {
    const { ano, anoCivil, mes } = calendarioDoMes(entrada, indice);
    const consumo = entrada.consumoMensal[mes - 1];
    const geracao = geracaoMensal(dimensionamento.kwpInstalado, entrada.hspMensal[mes - 1], diasDoMes(anoCivil, mes),
      premissas.performanceRatio, entrada.modulo.degradacaoAnual, ano);

    const faturado = faturarMes({
      mes: indice, consumo, geracao, simultaneidade: premissas.simultaneidade, consumoMinimo: premissas.consumoMinimo,
      ...precosDoAno(ano, anoCivil),
      regime: regimeDoMes(entrada, anoCivil),
      validadeDosCreditosMeses: premissas.validadeDosCreditosMeses,
    }, creditos);
    creditos = faturado.creditos;
    meses.push({ ano, anoCivil, mes, consumo, ...faturado.resultado });
  }
  return meses;
}

// Operação, manutenção e troca do inversor seguem o reajuste da tarifa, para o fluxo todo ficar em valores nominais.
function resumirAnos(meses: MesSimulado[], entrada: EntradaSimulacao): AnoSimulado[] {
  const { premissas, investimento } = entrada;
  const anos: AnoSimulado[] = [];
  let fluxoAcumulado: Decimal = investimento.neg();

  for (let ano = 1; ano <= premissas.horizonteAnos; ano++) {
    const doAno = meses.filter((mes) => mes.ano === ano);
    const correcao = premissas.reajusteAnual.plus(1).pow(ano - 1);
    const economia = reais(Decimal.sum(...doAno.map((mes) => mes.economia)));
    const operacaoManutencao = reais(investimento.times(premissas.operacaoManutencaoAnual).times(correcao));
    const trocaDoInversor = reais(premissas.trocaDoInversor?.ano === ano ? premissas.trocaDoInversor.custo.times(correcao) : 0);
    const fluxoDeCaixa = reais(economia.minus(operacaoManutencao).minus(trocaDoInversor));
    fluxoAcumulado = fluxoAcumulado.plus(fluxoDeCaixa);
    anos.push({
      ano, geracao: kwh(Decimal.sum(...doAno.map((mes) => mes.geracao))), economia, operacaoManutencao,
      trocaDoInversor, fluxoDeCaixa, fluxoAcumulado: reais(fluxoAcumulado),
    });
  }
  return anos;
}

function alertasDaSimulacao(entrada: EntradaSimulacao, meses: MesSimulado[], indicadores: Indicadores): Alerta[] {
  const alertas: Alerta[] = [];
  if (Decimal.sum(...entrada.consumoMensal).div(12).lte(entrada.premissas.consumoMinimo)) {
    alertas.push({ codigo: 'CONSUMO_ABAIXO_DO_MINIMO', mensagem: 'O consumo médio não passa do mínimo da ligação: a conta já é a mínima e o sistema dificilmente compensa.' });
  }
  const vencidos = Decimal.sum(...meses.map((mes) => mes.creditosVencidos));
  if (vencidos.gt(Decimal.sum(...meses.map((mes) => mes.geracao)).times(LIMITE_DE_CREDITOS_VENCIDOS))) {
    alertas.push({ codigo: 'CREDITOS_VENCIDOS', mensagem: 'Parte dos créditos vence sem uso: o sistema gera mais do que a casa consome.' });
  }
  // "Não se paga" é o acumulado nunca ficar positivo: a TIR pode faltar por outros motivos, com o retorno garantido.
  if (indicadores.paybackSimplesAnos === null) alertas.push({ codigo: 'TIR_NAO_CALCULAVEL', mensagem: 'O investimento não se paga no horizonte simulado.' });
  return alertas;
}

export function simular(entrada: EntradaSimulacao): ResultadoSimulacao {
  const { premissas } = entrada;
  const dimensionamento = dimensionarSimulacao(entrada);
  const serieMensal = simularMeses(entrada, dimensionamento);
  const resumoAnual = resumirAnos(serieMensal, entrada);
  const indicadores = calcularIndicadores([reais(entrada.investimento.neg()), ...resumoAnual.map((ano) => ano.fluxoDeCaixa)], premissas.taxaDesconto);
  return {
    dimensionamento,
    serieMensal,
    resumoAnual,
    indicadores: {
      ...indicadores,
      economiaPrimeiroAno: resumoAnual[0].economia,
      economiaTotal: reais(Decimal.sum(...resumoAnual.map((ano) => ano.economia))),
    },
    alertas: [...dimensionamento.alertas, ...alertasDaSimulacao(entrada, serieMensal, indicadores)],
  };
}
