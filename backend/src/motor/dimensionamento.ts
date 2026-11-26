// Dimensionamento do sistema: potência, número de módulos e escolha do inversor.
import { Decimal } from 'decimal.js';
import { kwh, kwp, type Alerta, type Fracao, type Kwh, type Kwp } from './tipos.ts';

// Ano não bissexto: o dimensionamento usa 365 dias.
const DIAS_POR_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
// Razão CC/CA (kWp ÷ potência CA do inversor). A escolha prefere a faixa de boa prática; o aviso só sai do que
// é aceitável: abaixo de 1,00 o inversor é maior que o necessário, e acima de 1,40 há perda por ceifamento.
const RAZAO_MINIMA = new Decimal('1.15');
const RAZAO_MAXIMA = new Decimal('1.35');
const RAZAO_ACEITAVEL_MINIMA = new Decimal('1.00');
const RAZAO_DE_CEIFAMENTO = new Decimal('1.40');
// Microgeração vai até 75 kW de potência instalada em corrente alternada, a dos inversores (Lei 14.300, art. 1º).
// Acima disso é minigeração, com outras regras de conexão: o resultado vale só como referência. Conta também o
// sistema que nem 75 kW de inversor atenderiam sem ceifamento, porque a lista pode não ter inversor maior.
const LIMITE_DA_MICROGERACAO_KW = new Decimal(75);

export interface EntradaDimensionamento {
  // 12 valores, de janeiro a dezembro.
  consumoMensal: Kwh[];
  hspMensal: Decimal[];
  performanceRatio: Fracao;
  coberturaAlvo: Fracao;
  potenciaModuloW: Decimal;
  inversoresKw: Decimal[];
  // Para o alvo compensável: mínimo da ligação, simultaneidade e Fio B cobrado ÷ tarifa cheia (média do 1º ano).
  consumoMinimo: Kwh;
  simultaneidade: Fracao;
  fracaoDoFioB: Fracao;
  // Quantos módulos cabem na área informada pelo cliente.
  numeroMaximoDeModulos?: number;
  // Quantidade definida pelo operador na revisão do orçamento: ignora o cálculo e o limite de área.
  numeroFixoDeModulos?: number;
}

export interface Dimensionamento {
  // A energia por ano que a conta consegue compensar: o que o sistema deve gerar.
  consumoCompensavelAnual: Kwh;
  kwpAlvo: Kwp;
  numeroModulos: number;
  kwpInstalado: Kwp;
  inversorKw: Decimal | null;
  razaoCcCa: Decimal | null;
  alertas: Alerta[];
}

function distanciaDaFaixa(razao: Decimal): Decimal {
  if (razao.lt(RAZAO_MINIMA)) return RAZAO_MINIMA.minus(razao);
  if (razao.gt(RAZAO_MAXIMA)) return razao.minus(RAZAO_MAXIMA);
  return new Decimal(0);
}

// O menor inversor com a razão na faixa; sem nenhum, o de razão mais próxima da faixa.
function escolherInversor(potencia: Kwp, inversoresKw: Decimal[]): Pick<Dimensionamento, 'inversorKw' | 'razaoCcCa' | 'alertas'> {
  if (inversoresKw.length === 0) {
    return { inversorKw: null, razaoCcCa: null, alertas: [{ codigo: 'SEM_INVERSOR_COMPATIVEL', mensagem: 'Nenhum inversor disponível para esta potência.' }] };
  }
  const opcoes = [...inversoresKw]
    .sort((a, b) => a.comparedTo(b))
    .map((inversorKw) => ({ inversorKw, razaoCcCa: potencia.div(inversorKw) }));
  const escolhida = opcoes.reduce((melhor, opcao) => (distanciaDaFaixa(opcao.razaoCcCa).lt(distanciaDaFaixa(melhor.razaoCcCa)) ? opcao : melhor));

  const alertas: Alerta[] = [];
  if (escolhida.razaoCcCa.lt(RAZAO_ACEITAVEL_MINIMA) || escolhida.razaoCcCa.gt(RAZAO_DE_CEIFAMENTO)) {
    alertas.push({ codigo: 'RAZAO_CC_CA_FORA_DA_FAIXA', mensagem: `Razão CC/CA de ${escolhida.razaoCcCa.toFixed(2).replace('.', ',')}, fora da faixa de 1,00 a 1,40.` });
  }
  if (escolhida.razaoCcCa.gt(RAZAO_DE_CEIFAMENTO)) {
    alertas.push({ codigo: 'CEIFAMENTO', mensagem: 'Razão CC/CA acima de 1,40: parte da geração nos horários de pico se perde no inversor.' });
  }
  if (escolhida.inversorKw.gt(LIMITE_DA_MICROGERACAO_KW) || potencia.gt(LIMITE_DA_MICROGERACAO_KW.times(RAZAO_DE_CEIFAMENTO))) {
    alertas.push({
      codigo: 'ACIMA_DA_MICROGERACAO',
      mensagem: 'O sistema passa de 75 kW, o limite da microgeração (Lei 14.300). Acima disso o projeto é de minigeração, com outras regras de conexão e, em geral, ligação em média tensão: o resultado vale só como referência.',
    });
  }
  return { ...escolhida, alertas };
}

// Com o custo de disponibilidade como piso da fatura (REN 1.000, art. 655-I), cada kWh compensado tira dela a tarifa
// menos o Fio B, e a compensação para no mínimo: gerar além disso vira crédito sem uso. Por mês:
// alvo = mín(consumo, máx(0, consumo − mínimo) ÷ (1 − f × (1 − s))), com f = Fio B ÷ tarifa cheia e s a simultaneidade.
// Sem Fio B (GD I), o alvo é o consumo menos o mínimo, como na regra antiga.
function consumoCompensavel(entrada: EntradaDimensionamento): Kwh[] {
  const divisor = new Decimal(1).minus(entrada.fracaoDoFioB.times(new Decimal(1).minus(entrada.simultaneidade)));
  return entrada.consumoMensal.map((consumo) => kwh(Decimal.min(consumo, Decimal.max(0, consumo.minus(entrada.consumoMinimo)).div(divisor))));
}

// kWp alvo = cobertura × consumo compensável no ano ÷ (PR × Σ HSP × dias); módulos arredondados para cima, ao menos 1.
export function dimensionar(entrada: EntradaDimensionamento): Dimensionamento {
  const consumoAnual = Decimal.sum(...entrada.consumoMensal);
  const consumoCompensavelAnual = kwh(Decimal.sum(...consumoCompensavel(entrada)));
  const horasDeSolNoAno = Decimal.sum(...entrada.hspMensal.map((hsp, indice) => hsp.times(DIAS_POR_MES[indice])));
  const kwpAlvo = kwp(entrada.coberturaAlvo.times(consumoCompensavelAnual).div(entrada.performanceRatio.times(horasDeSolNoAno)));
  const necessarios = Math.max(1, kwpAlvo.times(1000).div(entrada.potenciaModuloW).ceil().toNumber());
  const { numeroModulos, alertas } = limitarModulos(necessarios, entrada);
  const kwpInstalado = kwp(entrada.potenciaModuloW.times(numeroModulos).div(1000));
  const inversor = escolherInversor(kwpInstalado, entrada.inversoresKw);
  return {
    consumoCompensavelAnual, kwpAlvo, numeroModulos, kwpInstalado, ...inversor,
    alertas: [...alertaDoMinimo(entrada, consumoAnual, consumoCompensavelAnual), ...alertas, ...inversor.alertas],
  };
}

// Quando o mínimo da ligação reduz o sistema, a cobertura fica abaixo de 100% de propósito. Com o consumo médio no
// mínimo ou abaixo dele, quem explica é o alerta do consumo; com a quantidade fixada pela equipe, o alvo não vale.
function alertaDoMinimo(entrada: EntradaDimensionamento, consumoAnual: Decimal, compensavel: Kwh): Alerta[] {
  const ateOMinimo = consumoAnual.div(12).lte(entrada.consumoMinimo);
  if (entrada.numeroFixoDeModulos !== undefined || ateOMinimo || compensavel.gte(consumoAnual)) return [];
  return [{
    codigo: 'LIMITADO_PELO_MINIMO',
    mensagem: 'Parte da conta é a taxa mínima da ligação, paga com ou sem solar: módulos para cobri-la gerariam créditos sem uso. O sistema cobre o que a conta consegue compensar.',
  }];
}

function limitarModulos(necessarios: number, entrada: EntradaDimensionamento): { numeroModulos: number; alertas: Alerta[] } {
  if (entrada.numeroFixoDeModulos !== undefined) return { numeroModulos: entrada.numeroFixoDeModulos, alertas: [] };
  const maximo = entrada.numeroMaximoDeModulos;
  if (maximo === undefined || necessarios <= maximo) return { numeroModulos: necessarios, alertas: [] };
  return {
    numeroModulos: maximo,
    alertas: [{ codigo: 'AREA_INSUFICIENTE', mensagem: `A área informada comporta ${maximo} módulo(s), menos que os ${necessarios} necessários: o sistema cobre só parte do consumo.` }],
  };
}
