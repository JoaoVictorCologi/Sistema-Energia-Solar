import type { HorasDeSol, Inclinacao, LocalDoCep, Orientacao, PedidoDeSimulacao, PerfilDeConsumo, Simulacao, Subgrupo, TipoDePagamento, TipoDeTelhado, TipoLigacao } from '../../services/api.ts';
import { mesesPossiveisDaConta } from '../../utils/meses.ts';
import { lerNumero, lerNumeroOpcional } from '../../utils/numeros.ts';

// Dados do formulário do simulador: o que foi digitado, a conferência dos campos e o corpo enviado à API.

export const NAO_SEI = 'naoSei';

// Vazio significa ainda sem resposta. "Não sei" é uma resposta: não vai para a API, e o cálculo usa o valor típico.
type Resposta<Valor extends string> = Valor | typeof NAO_SEI | '';

export interface DadosDaSimulacao {
  cep: string;
  distribuidora: string;
  subgrupo: Subgrupo;
  tipoLigacao: TipoLigacao | '';
  // O mesmo número é o consumo do cálculo, o kWh da conta e o primeiro mês do histórico: o cliente o informa uma única vez.
  consumo: string;
  valorDaConta: string;
  iluminacao: string;
  // Mês da conta de luz, 'AAAA-MM': o mais recente do histórico de 12 meses.
  mesDaConta: string;
  // Os 11 meses antes do da conta, na ordem do histórico impresso nela: do mais recente para o mais antigo.
  mesesAnteriores: string[];
  perfil: Resposta<PerfilDeConsumo>;
  aumento: string;
  horasDeSol: Resposta<HorasDeSol>;
  orientacao: Resposta<Orientacao>;
  inclinacao: Resposta<Inclinacao>;
  tipoDeTelhado: Resposta<TipoDeTelhado>;
  area: string;
  jaTemSolar: Resposta<'sim' | 'nao'>;
  protocoloEm: string;
  pagamento: Resposta<TipoDePagamento>;
}

export const DADOS_VAZIOS: DadosDaSimulacao = {
  cep: '', distribuidora: '', subgrupo: 'B1', tipoLigacao: '', consumo: '', valorDaConta: '', iluminacao: '', mesDaConta: '', mesesAnteriores: Array.from({ length: 11 }, () => ''),
  perfil: '', aumento: '', horasDeSol: '', orientacao: '', inclinacao: '', tipoDeTelhado: '', area: '', jaTemSolar: '', protocoloEm: '', pagamento: '',
};

// Desistir do histórico apaga também os meses anteriores: campos escondidos nunca podem barrar o envio.
export const SEM_HISTORICO: Pick<DadosDaSimulacao, 'mesDaConta' | 'mesesAnteriores'> = { mesDaConta: '', mesesAnteriores: DADOS_VAZIOS.mesesAnteriores };

// Respostas revisadas depois que o mês da conta saiu do prazo da API: o histórico daquela conta não vale mais e volta vazio.
export function descartarHistoricoForaDoPrazo(dados: DadosDaSimulacao): DadosDaSimulacao {
  return mesesPossiveisDaConta().includes(dados.mesDaConta) ? dados : { ...dados, ...SEM_HISTORICO };
}

// Trafega no estado do histórico entre o formulário e o resultado, para o cliente poder voltar e corrigir uma resposta.
export interface EstadoDoResultado {
  simulacao?: Simulacao;
  dados?: DadosDaSimulacao;
}

// As chaves são os caminhos usados pela API em `fields`: erros da tela e do backend aparecem no mesmo lugar.
export type ErrosDaSimulacao = Record<string, string>;

export const somenteNumeros = (texto: string) => texto.replace(/\D/g, '');

const hojeEmSaoPaulo = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

function conferirImovel({ cep, distribuidora }: DadosDaSimulacao, local: LocalDoCep | null, erroDoCep?: string): ErrosDaSimulacao {
  const erros: ErrosDaSimulacao = {};
  if (somenteNumeros(cep).length !== 8) erros.cep = 'Informe o CEP com 8 números.';
  else if (!local) erros.cep = erroDoCep ?? 'Aguarde a busca da cidade.';
  else if (!local.atendido) erros.cep = 'Ainda não temos a tarifa da distribuidora desta cidade. Fale com a equipe pelo WhatsApp.';
  if (local?.escolhaNecessaria && !distribuidora) erros.distribuidora = 'Escolha a distribuidora que aparece na sua conta de luz.';
  return erros;
}

// Com os 12 meses, a média deles é o consumo: o mês da conta pode ter sido zero (casa vazia, por exemplo).
const historicoCompleto = ({ mesDaConta, mesesAnteriores }: DadosDaSimulacao) =>
  mesesPossiveisDaConta().includes(mesDaConta) && mesesAnteriores.every((mes) => mes.trim() !== '');

function conferirConsumo(dados: DadosDaSimulacao, valor: number | undefined): string | undefined {
  const kwh = lerNumero(dados.consumo);
  if (dados.consumo.trim() === '' || Number.isNaN(kwh)) return 'Informe o consumo em kWh (só números).';
  if (kwh > 20_000) return 'O simulador aceita até 20.000 kWh por mês.';
  if (kwh >= 1 || (kwh === 0 && historicoCompleto(dados) && valor === undefined)) return undefined;
  return valor === undefined ? 'Informe pelo menos 1 kWh.' : 'Com o valor da conta, informe o consumo dela: pelo menos 1 kWh.';
}

function conferirConta(dados: DadosDaSimulacao): ErrosDaSimulacao {
  const erros: ErrosDaSimulacao = {};
  if (!dados.tipoLigacao) erros.tipoLigacao = 'Selecione o tipo de ligação.';
  const valor = lerNumeroOpcional(dados.valorDaConta);
  const publica = lerNumeroOpcional(dados.iluminacao);
  const consumo = conferirConsumo(dados, valor);
  if (consumo) erros.consumoMedioKwh = consumo;
  if (valor !== undefined && !(valor >= 1 && valor <= 1_000_000)) erros['conta.valorReais'] = 'Informe o valor da conta em reais.';
  if (valor === undefined && publica !== undefined) erros['conta.valorReais'] = 'Para descontar a iluminação pública, informe o valor da conta.';
  if (publica !== undefined && !(publica >= 0 && publica <= 10_000)) erros['conta.iluminacaoPublicaReais'] = 'Informe a iluminação pública em reais, até R$ 10.000.';
  else if (valor !== undefined && publica !== undefined && !(publica < valor)) erros['conta.iluminacaoPublicaReais'] = 'A iluminação pública não pode passar do valor da conta.';
  return erros;
}

// Sem nenhum mês anterior preenchido, não há histórico: o mês da conta sozinho não vai para a API.
function conferirHistorico({ consumo, mesDaConta, mesesAnteriores }: DadosDaSimulacao): ErrosDaSimulacao {
  const preenchidos = mesesAnteriores.filter((mes) => mes.trim() !== '');
  if (preenchidos.length === 0) return {};
  if (!mesesPossiveisDaConta().includes(mesDaConta)) return { 'historicoDeConsumo.mesMaisRecente': 'Escolha o mês da sua conta de luz.' };
  const faltam = mesesAnteriores.length - preenchidos.length;
  if (faltam > 0) return { 'historicoDeConsumo.kwh': `Faltam ${faltam} mês(es). Preencha os 12 ou deixe os anteriores em branco.` };
  const numeros = mesesAnteriores.map(lerNumero);
  if (numeros.some((mes) => !(mes >= 0 && mes <= 20_000))) return { 'historicoDeConsumo.kwh': 'Cada mês precisa ficar entre 0 e 20.000 kWh.' };
  if (numeros.reduce((soma, mes) => soma + mes, lerNumero(consumo)) < 12) return { 'historicoDeConsumo.kwh': 'A média dos 12 meses precisa ser de pelo menos 1 kWh.' };
  return {};
}

const faixaInvalida = (texto: string, minimo: number, maximo: number) => {
  const valor = lerNumeroOpcional(texto);
  return valor !== undefined && !(valor >= minimo && valor <= maximo);
};

// Superfície plana não tem direção: a orientação acompanha a inclinação plana, e sair do plano pede a direção de novo.
export function mudancaDaInclinacao(inclinacao: DadosDaSimulacao['inclinacao'], { orientacao }: DadosDaSimulacao): Partial<DadosDaSimulacao> {
  if (inclinacao === 'plano') return { inclinacao, orientacao: 'plano' };
  return { inclinacao, ...(orientacao === 'plano' && { orientacao: '' }) };
}

function conferirFaixasEData({ aumento, area, jaTemSolar, protocoloEm }: DadosDaSimulacao): ErrosDaSimulacao {
  return {
    ...(faixaInvalida(aumento, 0, 5_000) && { aumentoPrevistoKwh: 'Informe um aumento de 0 a 5.000 kWh por mês.' }),
    ...(faixaInvalida(area, 1, 10_000) && { 'telhado.areaM2': 'Informe a área entre 1 e 10.000 m².' }),
    // Sem a data, o pedido iria sem `solarExistente`, e a equipe perderia o aviso de ampliação.
    ...(jaTemSolar === 'sim' && !protocoloEm && { 'solarExistente.protocoloEm': 'Informe a data do pedido de ligação. Se não lembrar o dia, uma data aproximada serve.' }),
    ...(jaTemSolar === 'sim' && protocoloEm > hojeEmSaoPaulo() && { 'solarExistente.protocoloEm': 'A data não pode estar no futuro.' }),
  };
}

const MARQUE_UMA_OPCAO = 'Marque uma opção. Se não souber, marque “Não sei”.';

// Nada vem marcado: a resposta é uma escolha consciente de quem mora na casa, mesmo quando é "não sei".
function conferirEscolhas(dados: DadosDaSimulacao): ErrosDaSimulacao {
  const escolhas: [string, string][] = [
    ['perfilDeConsumo', dados.perfil], ['telhado.horasDeSol', dados.horasDeSol], ['telhado.orientacao', dados.orientacao],
    ['telhado.inclinacao', dados.inclinacao], ['telhado.tipo', dados.tipoDeTelhado], ['jaTemSolar', dados.jaTemSolar], ['pagamentoPreferido', dados.pagamento],
  ];
  return Object.fromEntries(escolhas.filter(([, valor]) => !valor).map(([campo]) => [campo, MARQUE_UMA_OPCAO]));
}

// Conferência antes do envio, com as mesmas regras do backend, que valida de novo.
export function conferirDados(dados: DadosDaSimulacao, local: LocalDoCep | null, erroDoCep?: string): ErrosDaSimulacao {
  return {
    ...conferirImovel(dados, local, erroDoCep), ...conferirConta(dados), ...conferirHistorico(dados),
    ...conferirFaixasEData(dados), ...conferirEscolhas(dados),
  };
}

// Na ordem da conta, como a API recebe: o consumo da conta e, depois dele, os 11 meses anteriores.
function montarHistorico({ consumo, mesDaConta, mesesAnteriores }: DadosDaSimulacao): PedidoDeSimulacao['historicoDeConsumo'] {
  if (mesesAnteriores.some((mes) => mes.trim() === '')) return undefined;
  return { mesMaisRecente: mesDaConta, kwh: [lerNumero(consumo), ...mesesAnteriores.map(lerNumero)] };
}

function respondida<Valor extends string>(resposta: Resposta<Valor>): Valor | undefined {
  return resposta === '' || resposta === NAO_SEI ? undefined : resposta;
}

function montarTelhado(dados: DadosDaSimulacao): PedidoDeSimulacao['telhado'] {
  const telhado = {
    ...(respondida(dados.horasDeSol) && { horasDeSol: respondida(dados.horasDeSol) }),
    ...(respondida(dados.orientacao) && { orientacao: respondida(dados.orientacao) }),
    ...(respondida(dados.inclinacao) && { inclinacao: respondida(dados.inclinacao) }),
    ...(respondida(dados.tipoDeTelhado) && { tipo: respondida(dados.tipoDeTelhado) }),
    ...(dados.area.trim() && { areaM2: lerNumero(dados.area) }),
  };
  return Object.keys(telhado).length > 0 ? telhado : undefined;
}

function montarConta(dados: DadosDaSimulacao): PedidoDeSimulacao['conta'] {
  const valorReais = lerNumeroOpcional(dados.valorDaConta);
  if (valorReais === undefined) return undefined;
  const iluminacao = lerNumeroOpcional(dados.iluminacao);
  return {
    valorReais, consumoKwh: lerNumero(dados.consumo), ...(iluminacao !== undefined && { iluminacaoPublicaReais: iluminacao }),
    ...(mesesPossiveisDaConta().includes(dados.mesDaConta) && { mesReferencia: dados.mesDaConta }),
  };
}

// Apenas o que foi respondido vai para a API: "não sei" e campos em branco mantêm o valor típico no cálculo.
export function montarPedido(dados: DadosDaSimulacao): PedidoDeSimulacao {
  if (!dados.tipoLigacao) throw new Error('Tipo de ligação sem conferência.');
  const conta = montarConta(dados);
  const historicoDeConsumo = montarHistorico(dados);
  const telhado = montarTelhado(dados);
  const perfilDeConsumo = respondida(dados.perfil);
  const pagamentoPreferido = respondida(dados.pagamento);
  return {
    cep: somenteNumeros(dados.cep), tipoLigacao: dados.tipoLigacao, subgrupo: dados.subgrupo,
    // Com os 12 meses, a média deles é o consumo: o mês da conta já vai dentro do histórico.
    ...(!historicoDeConsumo && { consumoMedioKwh: lerNumero(dados.consumo) }),
    ...(dados.distribuidora && { distribuidora: dados.distribuidora }),
    ...(conta && { conta }),
    ...(historicoDeConsumo && { historicoDeConsumo }),
    ...(perfilDeConsumo && { perfilDeConsumo }),
    ...(telhado && { telhado }),
    ...(dados.jaTemSolar === 'sim' && dados.protocoloEm && { solarExistente: { protocoloEm: dados.protocoloEm } }),
    ...(dados.aumento.trim() && { aumentoPrevistoKwh: lerNumero(dados.aumento) }),
    ...(pagamentoPreferido && { pagamentoPreferido }),
  };
}

// O que só quem mora na casa sabe: a conta, o consumo de cada mês, o horário de uso e o sol no telhado.
// Sem alguma dessas respostas, o cálculo usa valores típicos e fica menos preciso.
export function faltamDadosDaCasa(dados: DadosDaSimulacao): boolean {
  const telhado = [dados.horasDeSol, dados.orientacao, dados.inclinacao].some((resposta) => respondida(resposta));
  return !montarConta(dados) || !montarHistorico(dados) || !respondida(dados.perfil) || !telhado;
}
