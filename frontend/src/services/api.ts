// Camada de acesso à API: todas as chamadas ao backend e os tipos das respostas.
// As rotas são definidas em backend/src/routes.

export type Papel = 'admin' | 'gestor' | 'operador';

export interface Usuario {
  id: number;
  nome: string;
  email: string;
  papel: Papel;
}

interface CorpoDeErro {
  error?: { code?: string; message?: string; fields?: Record<string, string> };
}

// Erro no formato padrão do backend: { error: { code, message, fields? } }.
export class ErroDaApi extends Error {
  readonly status: number;
  readonly codigo: string;
  readonly campos: Record<string, string>;

  constructor(status: number, codigo: string, mensagem: string, campos: Record<string, string> = {}) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
    this.campos = campos;
  }
}

// O cookie de sessão é enviado pelo navegador. Em desenvolvimento, o proxy do Vite mantém site e API na mesma origem.
async function requisitar<T>(caminho: string, opcoes: { metodo?: string; corpo?: unknown } = {}): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch('/api' + caminho, {
      method: opcoes.metodo ?? 'GET',
      headers: opcoes.corpo === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: opcoes.corpo === undefined ? undefined : JSON.stringify(opcoes.corpo),
    });
  } catch {
    throw new ErroDaApi(0, 'SEM_CONEXAO', 'Não foi possível falar com o servidor. Confira a conexão e tente de novo.');
  }

  if (resposta.status === 204) return undefined as T;
  const dados: unknown = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const erro = (dados as CorpoDeErro | null)?.error;
    throw new ErroDaApi(
      resposta.status,
      erro?.code ?? 'ERRO_INTERNO',
      erro?.message ?? 'Algo deu errado. Tente de novo em instantes.',
      erro?.fields,
    );
  }
  return dados as T;
}

// ── Sessão ──

export async function entrar(email: string, senha: string): Promise<Usuario> {
  const { usuario } = await requisitar<{ usuario: Usuario }>('/auth/login', { metodo: 'POST', corpo: { email, senha } });
  return usuario;
}

// A resposta traz um cookie novo para esta sessão; as outras sessões do usuário deixam de valer.
export async function trocarMinhaSenha(senhaAtual: string, novaSenha: string): Promise<void> {
  await requisitar<void>('/auth/senha', { metodo: 'POST', corpo: { senhaAtual, novaSenha } });
}

export async function sair(): Promise<void> {
  await requisitar<void>('/auth/logout', { metodo: 'POST' });
}

// Sem sessão válida (401), devolve null em vez de lançar erro: é a situação normal de quem ainda não entrou.
export async function buscarUsuarioLogado(): Promise<Usuario | null> {
  try {
    const { usuario } = await requisitar<{ usuario: Usuario }>('/auth/me');
    return usuario;
  } catch (erro) {
    if (erro instanceof ErroDaApi && erro.status === 401) return null;
    throw erro;
  }
}

// ── Simulação pública ──

export type TipoLigacao = 'monofasico' | 'bifasico' | 'trifasico';
export type Subgrupo = 'B1' | 'B2' | 'B3';

export interface OpcaoDeDistribuidora {
  cnpj: string;
  sigla: string;
  // Distribuidora com mais conjuntos no município; indicada apenas quando há mais de uma opção.
  sugerida: boolean;
}

// Cobertura nacional: com uma distribuidora, a escolha é automática; com várias, o visitante escolhe;
// sem nenhuma, `atendido` é false.
export interface LocalDoCep {
  cep: string;
  cidade: string;
  uf: string;
  atendido: boolean;
  distribuidoras: OpcaoDeDistribuidora[];
  escolhaNecessaria: boolean;
}

export interface MesDoPrimeiroAno {
  anoCivil: number;
  mes: number;
  consumoKwh: number;
  geracaoKwh: number;
  faturaSemSolar: number;
  faturaComSolar: number;
  economia: number;
}

export interface AlertaDaSimulacao {
  codigo: string;
  mensagem: string;
}

export type OrigemDaPremissa = 'informado' | 'estimado' | 'revisado';
export type TipoDePagamento = 'avista' | 'parcelado' | 'financiado';
export type PerfilDeConsumo = 'noite' | 'equilibrado' | 'dia';
export type HorasDeSol = 'diaTodo' | 'de6a8' | 'de4a6' | 'menosDe4';
export type Orientacao = 'norte' | 'nordeste' | 'noroeste' | 'leste' | 'oeste' | 'sudeste' | 'sudoeste' | 'sul' | 'plano';
export type Inclinacao = 'plano' | 'pouca' | 'media' | 'muita';
export type TipoDeTelhado = 'ceramica' | 'metalico' | 'fibrocimento' | 'laje' | 'solo';

// Lei 14.300: quem gera paga parte do uso da rede (o Fio B) sobre a energia compensada, num percentual que sobe até 2029.
// Os valores da região só vêm com `valorPublicado`, quando a ANEEL publicou o Fio B da tarifa vigente; senão, chegam null.
export interface FioB {
  distribuidora: string;
  // Ano do primeiro mês simulado.
  ano: number;
  percentual: number;
  proximosAnos: { ano: number; percentual: number }[];
  valorPublicado: boolean;
  // Com impostos, no primeiro ano.
  cobrancaPorKwhCompensado: number | null;
  mediaMensalNoPrimeiroAno: number | null;
}

export type NomeDaBandeira = 'verde' | 'amarela' | 'vermelha_p1' | 'vermelha_p2' | 'escassez_hidrica';

// Bandeira tarifária: adicional por kWh que a ANEEL aciona nos meses em que gerar energia fica mais caro.
// O cálculo usa a média dos últimos 12 meses em todo o período simulado.
export interface Bandeira {
  maisRecente: { mes: string; nome: NomeDaBandeira };
  // Até 12 meses ('AAAA-MM'), do mais antigo ao mais recente.
  ultimosMeses: { mes: string; nome: NomeDaBandeira }[];
  // Média, com impostos.
  adicionalMedioPorKwh: number;
  // Quanto a média soma, por mês, na conta sem solar, na data do cálculo.
  mediaMensalSemSolar: number;
}

interface Indicadores {
  economiaPrimeiroAno: number;
  economiaMensalMedia: number;
  economiaTotal: number;
  // null: o investimento não se paga em 25 anos.
  paybackSimplesAnos: number | null;
}

interface AnoDoResumo {
  ano: number;
  economia: number;
  fluxoAcumulado: number;
}

// O que o visitante recebe: economia, retorno, investimento estimado, como pagar, o Fio B e a bandeira.
// Valores já arredondados pelo backend; o frontend apenas os exibe.
export interface Simulacao {
  codigo: string;
  // distribuidora: a usada no cálculo; ausente nas simulações gravadas antes de o campo existir.
  local: { cidade: string; uf: string; distribuidora?: string };
  pedido: { tipoLigacao: TipoLigacao; subgrupo: Subgrupo; consumoMedioKwh: number };
  dimensionamento: { numeroModulos: number; kwpInstalado: number };
  investimentoEstimado: { valor: number; aviso: string };
  // Geração do 1º ano ÷ consumo do ano. Fica abaixo de 1 quando a área do telhado ou o limite de ampliação restringem o sistema.
  coberturaAlcancada: number;
  indicadores: Indicadores;
  primeiroAno: MesDoPrimeiroAno[];
  resumoAnual: AnoDoResumo[];
  // O sistema simulado entra sempre na regra atual, inclusive para quem já tem solar.
  fioB: FioB;
  // null: sem histórico de bandeiras, o cálculo considera a bandeira verde.
  // Ausente nos resultados guardados no histórico do navegador antes de a bandeira entrar na resposta.
  bandeira?: Bandeira | null;
  // Já filtrados pelo backend: só os que interessam ao cliente.
  alertas: AlertaDaSimulacao[];
}

export interface Premissas {
  distribuidora: string;
  // fim null: a ANEEL publicou a tarifa sem data de fim.
  vigenciaDaTarifa: { inicio: string; fim: string | null };
  // adicionalBandeira: média de 12 meses; ausente nos cálculos gravados antes de a bandeira entrar.
  tarifaSemImpostos: { te: number; tusd: number; fioB: number; adicionalBandeira?: number };
  tarifaComImpostos: number;
  tributos: { icms: number; pis: number; cofins: number };
  hspMedio: number;
  performanceRatio: number;
  simultaneidade: number;
  consumoMinimoKwh: number;
  reajusteAnual: number;
  taxaDesconto: number;
  inicio: { ano: number; mes: number };
  regime: string;
  versaoParametros: string;
  // Ausentes em cálculos gravados antes destas premissas existirem.
  origem?: { performanceRatio: OrigemDaPremissa; simultaneidade: OrigemDaPremissa; tributos: OrigemDaPremissa; telhado: OrigemDaPremissa; consumoMensal: OrigemDaPremissa };
  telhado?: { fator: number };
}

// O cálculo inteiro, como foi gravado. Só a equipe o vê: no detalhe da simulação e no orçamento.
export interface ResultadoCompleto {
  local: Simulacao['local'];
  pedido: Simulacao['pedido'];
  // potenciaModuloW: null no orçamento com mais de um modelo de módulo. inversorKw: no orçamento, a soma dos inversores da lista.
  dimensionamento: Simulacao['dimensionamento'] & { potenciaModuloW: number | null; inversorKw: number | null };
  indicadores: Indicadores & { vpl: number; tir: number | null; paybackDescontadoAnos: number | null };
  primeiroAno: MesDoPrimeiroAno[];
  resumoAnual: (AnoDoResumo & { geracaoKwh: number; fluxoDeCaixa: number })[];
  premissas: Premissas;
  // Ausente nos cálculos gravados antes de o Fio B entrar no resultado. null nos gravados pela regra antiga (GD I), de antes de
  // a ampliação de quem já tem solar entrar na regra atual.
  fioB?: FioB | null;
  // Ausente nos cálculos gravados antes de a bandeira entrar no resultado.
  bandeira?: Bandeira | null;
  // Todos, inclusive os técnicos (inversor) e os de dados de referência.
  alertas: AlertaDaSimulacao[];
}

// Perguntas opcionais do simulador. Campo ausente equivale a "não sei", e o cálculo usa o valor típico.
export interface RespostasDoRefinamento {
  // mesReferencia ('AAAA-MM'): o mês da conta, para tirar dela a bandeira daquele mês.
  conta?: { valorReais: number; consumoKwh: number; iluminacaoPublicaReais?: number; mesReferencia?: string };
  // Na ordem da conta de luz: kwh[0] é o mesMaisRecente ('AAAA-MM'), e cada posição seguinte é um mês mais antigo.
  historicoDeConsumo?: { mesMaisRecente: string; kwh: number[] };
  perfilDeConsumo?: PerfilDeConsumo;
  telhado?: { horasDeSol?: HorasDeSol; orientacao?: Orientacao; inclinacao?: Inclinacao; tipo?: TipoDeTelhado; areaM2?: number };
  solarExistente?: { protocoloEm: string };
  aumentoPrevistoKwh?: number;
  pagamentoPreferido?: TipoDePagamento;
}

export interface PedidoDeSimulacao extends RespostasDoRefinamento {
  cep: string;
  tipoLigacao: TipoLigacao;
  subgrupo: Subgrupo;
  // Obrigatório sem o histórico de 12 meses, cuja média o substitui.
  consumoMedioKwh?: number;
  // CNPJ de uma das opções do CEP; obrigatório quando há mais de uma.
  distribuidora?: string;
}

export type ContatoPreferido = 'whatsapp' | 'telefone' | 'email';
export type MelhorHorario = 'manha' | 'tarde' | 'noite';

export interface PedidoDeProposta {
  simulacao: string;
  nome: string;
  email: string;
  telefone: string;
  aceite: boolean;
  endereco?: { logradouro: string; numero?: string; complemento?: string; bairro?: string };
  contatoPreferido?: ContatoPreferido;
  melhorHorario?: MelhorHorario;
  // Consentimento separado do aceite da proposta (LGPD).
  autorizaUsoParaCalibracao?: boolean;
}

export async function consultarCep(cep: string): Promise<LocalDoCep> {
  return requisitar<LocalDoCep>(`/cep/${cep}`);
}

export async function simular(pedido: PedidoDeSimulacao): Promise<Simulacao> {
  const { simulacao } = await requisitar<{ simulacao: Simulacao }>('/simulacoes', { metodo: 'POST', corpo: pedido });
  return simulacao;
}

// Devolve apenas a mensagem de confirmação: a API não retorna dados do cliente.
export async function pedirProposta(pedido: PedidoDeProposta): Promise<string> {
  const { mensagem } = await requisitar<{ mensagem: string }>('/clientes', { metodo: 'POST', corpo: pedido });
  return mensagem;
}

// ── Área restrita ──

export type StatusDaProposta = 'rascunho' | 'enviada' | 'aceita' | 'recusada';
// Vencida não é um status gravado: é uma proposta enviada com a validade passada. Existe apenas como filtro da lista.
export type FiltroDeStatus = StatusDaProposta | 'vencida';
export type TipoDeEquipamento = 'modulo' | 'inversor';
export type TipoDeProduto = TipoDeEquipamento | 'material' | 'servico' | 'mao_de_obra';
// Regra de quantidade dos demais itens de um kit. Módulo e inversor entram pelo dimensionamento.
export type BaseDoItemDoKit = 'dimensionamento' | 'por_projeto' | 'por_modulo' | 'por_kwp' | 'por_inversor';

export interface Pagina {
  pagina: number;
  porPagina: number;
  total: number;
}

export interface ResumoDaImportacao {
  status: StatusDaImportacao;
  finalizadaEm: string | null;
}

export interface Painel {
  clientes: number;
  simulacoes: number;
  simulacoesComPedido: number;
  // Pedidos que ainda não viraram orçamento.
  pedidosNovos: number;
  // `enviada` inclui as vencidas.
  propostasPorStatus: Record<StatusDaProposta, number>;
  propostasVencidas: number;
  valorAceitoNoMes: number;
  ultimaImportacaoDeTarifas: ResumoDaImportacao | null;
}

export interface ClienteDaLista {
  id: number;
  nome: string;
  email: string;
  telefone: string;
  criadoEm: string;
}

export interface SimulacaoDoCliente {
  codigo: string;
  criadaEm: string;
  cidade: string;
  tipoLigacao: TipoLigacao;
  consumoMedioKwh: number;
  kwpInstalado: number;
  investimentoEstimado: number;
  economiaMensalMedia: number;
  distribuidora?: string;
  // O pedido como o cliente enviou. Os números do JSON gravado podem chegar como texto.
  respostas: RespostasGravadas | null;
}

export interface RespostasGravadas {
  conta?: { valorReais: number | string; consumoKwh: number | string; iluminacaoPublicaReais?: number | string; mesReferencia?: string };
  historicoDeConsumo?: { mesMaisRecente: string; kwh: (number | string)[] };
  perfilDeConsumo?: PerfilDeConsumo;
  telhado?: { horasDeSol?: HorasDeSol; orientacao?: Orientacao; inclinacao?: Inclinacao; tipo?: TipoDeTelhado; areaM2?: number | string };
  solarExistente?: { protocoloEm: string };
  aumentoPrevistoKwh?: number | string;
  pagamentoPreferido?: TipoDePagamento;
}

export interface SimulacaoDaLista {
  codigo: string;
  criadaEm: string;
  cidade: string;
  uf: string;
  distribuidora: string;
  tipoLigacao: TipoLigacao;
  consumoMedioKwh: number;
  kwpInstalado: number;
  investimentoEstimado: number;
  economiaMensalMedia: number;
  cliente: { id: number; nome: string } | null;
}

// Cobertura e parcela faltam nas simulações gravadas antes de existirem no resultado.
export interface SimulacaoCompleta extends ResultadoCompleto, Pick<Simulacao, 'codigo' | 'investimentoEstimado'>, Partial<Pick<Simulacao, 'coberturaAlcancada'>> {
  criadaEm: string;
  cliente: { id: number; nome: string } | null;
  respostas: RespostasGravadas | null;
  // Ausente nas simulações feitas antes de o investimento sair do kit padrão.
  composicaoDoInvestimento?: ComposicaoDoInvestimento;
}

export interface FiltroDeSimulacoes {
  de?: string;
  ate?: string;
  cidade?: string;
  comPedido?: 'true' | 'false';
  pagina: number;
}

export interface PropostaResumida {
  id: number;
  status: StatusDaProposta;
  investimento: number;
  validaAte: string;
  vencida: boolean;
  criadoEm: string;
}

export interface PropostaDaLista extends PropostaResumida {
  clienteId: number;
  clienteNome: string;
  versao: number;
}

export interface DetalheDoCliente {
  cliente: ClienteDaLista & {
    cep: string;
    aceiteEm: string;
    contatoPreferido: ContatoPreferido | null;
    melhorHorario: MelhorHorario | null;
    autorizaUsoParaCalibracao: boolean;
    endereco: { logradouro: string; numero: string | null; complemento: string | null; bairro: string | null } | null;
  };
  simulacoes: SimulacaoDoCliente[];
  propostas: PropostaResumida[];
}

// Módulo ou inversor: entram no dimensionamento, com fabricante, modelo e potência.
export interface Equipamento {
  id: number;
  tipo: TipoDeEquipamento;
  fabricante: string;
  modelo: string;
  potenciaW: number;
  degradacaoAnual: number | null;
  preco: number;
  ativo: boolean;
}

export interface Especificacao {
  nome: string;
  valor: string;
}

interface DadosDoCadastro {
  codigo: string | null;
  nome: string;
  categoriaId: number;
  // Texto livre: un, m, rolo, kWp…
  unidade: string;
  // Aceita quantidade com 2 casas (metro, kWp). Módulo e inversor nunca são fracionáveis.
  fracionavel: boolean;
  // A quantidade calculada no kit sobe para o múltiplo seguinte (caixa, rolo).
  multiploDeVenda: number | null;
  registroInmetro: string | null;
  especificacoes: Especificacao[];
}

interface MaterialOuServico {
  id: number;
  tipo: Exclude<TipoDeProduto, TipoDeEquipamento>;
  fabricante: string | null;
  modelo: string | null;
  potenciaW: null;
  degradacaoAnual: null;
  preco: number;
  ativo: boolean;
}

// Qualquer item do cadastro, com preço de custo. Na API, o produto se chama equipamento.
export type Produto = (Equipamento | MaterialOuServico) & DadosDoCadastro;

// Módulo e inversor exigem fabricante, modelo e potência; material, serviço e mão de obra, o nome.
export interface NovoProduto {
  tipo: TipoDeProduto;
  categoriaId: number;
  nome?: string;
  codigo?: string;
  fabricante?: string;
  modelo?: string;
  unidade?: string;
  fracionavel?: boolean;
  multiploDeVenda?: number;
  potenciaW?: number;
  degradacaoAnual?: number;
  registroInmetro?: string;
  especificacoes?: Especificacao[];
  preco: number;
}

// Tipo, fabricante, modelo e potência não mudam depois do cadastro. null apaga o campo opcional.
export interface MudancaDoProduto {
  nome?: string;
  codigo?: string | null;
  categoriaId?: number;
  unidade?: string;
  fracionavel?: boolean;
  multiploDeVenda?: number | null;
  registroInmetro?: string | null;
  especificacoes?: Especificacao[];
  preco?: number;
  ativo?: boolean;
}

// Mercadológico: departamento (nível 1) › categoria (2) › subcategoria (3). O produto fica numa categoria sem subcategorias.
export interface CategoriaDoMercadologico {
  id: number;
  paiId: number | null;
  nivel: 1 | 2 | 3;
  nome: string;
  ativa: boolean;
  subcategorias: CategoriaDoMercadologico[];
}

export interface KitResumido {
  id: number;
  nome: string;
  descricao: string | null;
  // O kit padrão é o que o simulador usa para o investimento estimado.
  padrao: boolean;
  ativo: boolean;
}

export interface ItemDoKit {
  id: number;
  base: BaseDoItemDoKit;
  fator: number;
  equipamento: { id: number; tipo: TipoDeProduto; codigo: string | null; nome: string; unidade: string; potenciaW: number | null; preco: number; ativo: boolean };
}

export interface Kit extends KitResumido {
  // Tem um módulo e um inversor ativos: só assim pode ser o padrão.
  completo: boolean;
  itens: ItemDoKit[];
}

// De onde veio o investimento estimado: o kit padrão para o sistema dimensionado, com a margem. Só a equipe vê.
export interface ComposicaoDoInvestimento {
  kit: string;
  itens: { equipamentoId: number; nome: string; unidade: string; quantidade: number; precoUnitario: number; valor: number }[];
  subtotal: number;
  margem: number;
  investimento: number;
}

export interface RevisaoDePremissas {
  performanceRatio?: number;
  simultaneidade?: number;
  telhado?: { horasDeSol?: HorasDeSol; orientacao?: Orientacao; inclinacao?: Inclinacao };
}

export interface AjusteDaProposta {
  id: number;
  tipo: 'desconto' | 'acrescimo';
  descricao: string;
  modo: 'valor' | 'percentual';
  valor: number;
  justificativa: string | null;
  // Negativo nos descontos.
  valorEmReais: number;
}

export interface CondicaoDaProposta {
  id: number;
  formaPagamentoId: number;
  nome: string;
  tipo: TipoDePagamento;
  taxaMensal: number;
  parcelas: number;
  carenciaDias: number;
  entrada: number;
  valorParcela: number;
  valorTotal: number;
  // null nas condições à vista.
  economiaMensalMenosParcela: number | null;
}

export interface EventoDaProposta {
  tipo: string;
  descricao: string;
  justificativa: string | null;
  usuario: string | null;
  criadoEm: string;
}

export interface VersaoDaProposta {
  id: number;
  versao: number;
  status: StatusDaProposta;
  investimento: number;
  validaAte: string;
  criadoEm: string;
}

// origem kit: a quantidade sai da regra do kit e acompanha o sistema. manual: a informada pela equipe, que não muda.
export interface ItemDaProposta {
  id: number;
  equipamentoId: number;
  codigo: string | null;
  nome: string;
  tipo: TipoDeProduto;
  unidade: string;
  fracionavel: boolean;
  departamento: string;
  origem: 'kit' | 'manual';
  base: BaseDoItemDoKit | null;
  fator: number | null;
  quantidade: number;
  // Custo: só a equipe vê.
  precoUnitario: number;
  custo: number;
}

// item: a mão de obra aparece na lista. nos_itens: fica embutida no valor dos outros itens. no_total: a lista sai sem valores.
export type MaoDeObraNoOrcamento = 'item' | 'nos_itens' | 'no_total';

// O que vai ao cliente, já sem custo. valor é null quando mostraValores é false; os valores somam o preço calculado.
export interface DocumentoDaProposta {
  maoDeObra: MaoDeObraNoOrcamento;
  mostraValores: boolean;
  itens: { departamento: string; nome: string; unidade: string; quantidade: number; valor: number | null }[];
}

// Leitura do snapshot gravado: os mesmos blocos da simulação pública, sem a estimativa de investimento e de parcela.
// Orçamentos antigos reabrem como foram gravados, por isso os campos mais recentes do snapshot são opcionais.
export interface Proposta extends ResultadoCompleto {
  id: number;
  clienteId: number;
  status: StatusDaProposta;
  vencida: boolean;
  versao: number;
  propostaRaizId: number | null;
  observacoes: string | null;
  // kitId: o kit de onde a lista nasceu, para "voltar ao kit".
  escolhas: { kitId?: number | null; revisao?: RevisaoDePremissas };
  investimento: number;
  validaAte: string;
  criadaEm: string;
  emitidaEm: string;
  cliente: { nome: string; email: string; telefone: string; cep: string };
  // Ausentes nos orçamentos gravados antes da lista de itens.
  itens?: ItemDaProposta[];
  documento?: DocumentoDaProposta;
  // subtotal: o custo dos itens. margem: em reais.
  precos: { subtotal?: number; margem: number; calculado?: number; ajustes?: number; investimento: number };
  ajustes?: AjusteDaProposta[];
  condicoes?: CondicaoDaProposta[];
  coberturaAlcancada?: number;
  estimadoPeloSimulador?: { investimento: number | null; economiaMensalMedia: number | null; paybackSimplesAnos: number | null; kwpInstalado: number | null };
  configuracaoUsada?: { margem: number; maoDeObraNoOrcamento?: MaoDeObraNoOrcamento; validadeDias: number; limiteDesconto: number };
  historico: EventoDaProposta[];
  versoes: VersaoDaProposta[];
}

// kitId refaz a lista pelo kit. A revisão de premissas exige justificativa.
export interface EdicaoDoRascunho {
  kitId?: number;
  revisao?: RevisaoDePremissas;
  justificativa?: string;
  observacoes?: string | null;
}

export interface NovoAjuste {
  tipo: 'desconto' | 'acrescimo';
  descricao: string;
  modo: 'valor' | 'percentual';
  valor: number;
  justificativa?: string;
}

export interface NovaCondicao {
  formaPagamentoId: number;
  entrada?: number;
  parcelas?: number;
  carenciaDias?: number;
}

export interface ConfiguracaoComercial {
  margem: number;
  maoDeObraNoOrcamento: MaoDeObraNoOrcamento;
  validadeDias: number;
  limiteDesconto: number;
  alteradoEm: string;
}

export interface FormaDePagamento {
  id: number;
  tipo: TipoDePagamento;
  nome: string;
  taxaMensal: number | null;
  parcelasMinimas: number;
  parcelasMaximas: number;
  entradaMinima: number;
  carenciaMaximaDias: number;
  descontoAvista: number;
  ativa: boolean;
}

export type DadosDaForma = Omit<FormaDePagamento, 'id' | 'tipo'>;

export interface UsuarioDaEquipe extends Usuario {
  criadoEm: string;
}

export type StatusDaImportacao = 'executando' | 'sucesso' | 'sem_alteracao' | 'erro';

export interface ExecucaoDeImportacao {
  id: number;
  status: StatusDaImportacao;
  iniciadaEm: string;
  finalizadaEm: string | null;
  linhasGravadas: number | null;
  mensagem: string | null;
}

export interface Importacao {
  tipo: string;
  descricao: string;
  agenda: string;
  ultimaExecucao: ExecucaoDeImportacao | null;
  ultimoSucessoEm: string | null;
  desatualizada: boolean;
}

// Monta a query string, omitindo os filtros vazios.
function consulta(parametros: Record<string, string | number | undefined>): string {
  const texto = new URLSearchParams(
    Object.entries(parametros).filter(([, valor]) => valor !== undefined && valor !== '').map(([chave, valor]) => [chave, String(valor)]),
  ).toString();
  return texto ? `?${texto}` : '';
}

export async function buscarPainel(): Promise<Painel> {
  return (await requisitar<{ painel: Painel }>('/admin/painel')).painel;
}

export async function listarClientes(filtro: { busca?: string; pagina: number }): Promise<Pagina & { clientes: ClienteDaLista[] }> {
  return requisitar(`/admin/clientes${consulta(filtro)}`);
}

export async function buscarCliente(id: number): Promise<DetalheDoCliente> {
  return requisitar(`/admin/clientes/${id}`);
}

export async function listarSimulacoes(filtro: FiltroDeSimulacoes): Promise<Pagina & { simulacoes: SimulacaoDaLista[] }> {
  return requisitar(`/admin/simulacoes${consulta({ ...filtro })}`);
}

// O resultado completo, com premissas, tarifas, indicadores financeiros e todos os alertas.
export async function buscarSimulacao(codigo: string): Promise<SimulacaoCompleta> {
  return (await requisitar<{ simulacao: SimulacaoCompleta }>(`/admin/simulacoes/${encodeURIComponent(codigo)}`)).simulacao;
}

// Cópia de tudo o que o sistema guarda sobre o titular: cadastro, simulações com as respostas e orçamentos.
export interface DadosDoTitular {
  exportadoEm: string;
  cliente: unknown;
  simulacoes: unknown[];
  propostas: unknown[];
}

export async function exportarDadosDoCliente(id: number): Promise<DadosDoTitular> {
  return requisitar(`/admin/clientes/${id}/dados`);
}

// Exclui de vez o cliente, as simulações e os orçamentos dele, inclusive os aceitos.
export async function excluirCliente(id: number): Promise<void> {
  await requisitar<void>(`/admin/clientes/${id}`, { metodo: 'DELETE' });
}

export interface LimpezaDeSimulacoes {
  diasSemPedido: number;
  criadasAntesDe: string;
}

// Prévia: quantas simulações sem pedido de proposta sairiam, sem excluir nada.
export async function preverLimpezaDeSimulacoes(dias: number): Promise<LimpezaDeSimulacoes & { quantidade: number }> {
  return requisitar(`/admin/simulacoes/limpeza${consulta({ diasSemPedido: dias })}`);
}

// Simulações com pedido de proposta nunca entram: elas só saem com a exclusão do cliente.
export async function limparSimulacoesSemPedido(dias: number): Promise<LimpezaDeSimulacoes & { excluidas: number }> {
  return requisitar('/admin/simulacoes/limpeza', { metodo: 'POST', corpo: { diasSemPedido: dias } });
}

export async function listarProdutos(): Promise<Produto[]> {
  return (await requisitar<{ equipamentos: Produto[] }>('/admin/equipamentos')).equipamentos;
}

export async function cadastrarProduto(novo: NovoProduto): Promise<Produto> {
  return (await requisitar<{ equipamento: Produto }>('/admin/equipamentos', { metodo: 'POST', corpo: novo })).equipamento;
}

export async function alterarProduto(id: number, mudanca: MudancaDoProduto): Promise<Produto> {
  return (await requisitar<{ equipamento: Produto }>(`/admin/equipamentos/${id}`, { metodo: 'PATCH', corpo: mudanca })).equipamento;
}

export async function buscarMercadologico(): Promise<CategoriaDoMercadologico[]> {
  return (await requisitar<{ categorias: CategoriaDoMercadologico[] }>('/admin/mercadologico')).categorias;
}

// Sem pai, nasce um departamento.
export async function criarCategoria(nova: { nome: string; paiId?: number }): Promise<void> {
  await requisitar('/admin/mercadologico', { metodo: 'POST', corpo: nova });
}

export async function alterarCategoria(id: number, mudanca: { nome?: string; ativa?: boolean }): Promise<void> {
  await requisitar(`/admin/mercadologico/${id}`, { metodo: 'PATCH', corpo: mudanca });
}

export async function listarKits(): Promise<KitResumido[]> {
  return (await requisitar<{ kits: KitResumido[] }>('/admin/kits')).kits;
}

export async function buscarKit(id: number): Promise<Kit> {
  return (await requisitar<{ kit: Kit }>(`/admin/kits/${id}`)).kit;
}

export async function criarKit(novo: { nome: string; descricao?: string }): Promise<Kit> {
  return (await requisitar<{ kit: Kit }>('/admin/kits', { metodo: 'POST', corpo: novo })).kit;
}

// padrao só liga: marcar outro kit como padrão desliga este.
export async function alterarKit(id: number, mudanca: { nome?: string; descricao?: string | null; ativo?: boolean; padrao?: true }): Promise<Kit> {
  return (await requisitar<{ kit: Kit }>(`/admin/kits/${id}`, { metodo: 'PATCH', corpo: mudanca })).kit;
}

// Módulo e inversor entram sem base e fator: a quantidade vem do dimensionamento.
export async function incluirItemNoKit(id: number, item: { equipamentoId: number; base?: BaseDoItemDoKit; fator?: number }): Promise<Kit> {
  return (await requisitar<{ kit: Kit }>(`/admin/kits/${id}/itens`, { metodo: 'POST', corpo: item })).kit;
}

export async function alterarItemDoKit(id: number, itemId: number, mudanca: { base?: BaseDoItemDoKit; fator?: number }): Promise<Kit> {
  return (await requisitar<{ kit: Kit }>(`/admin/kits/${id}/itens/${itemId}`, { metodo: 'PATCH', corpo: mudanca })).kit;
}

export async function removerItemDoKit(id: number, itemId: number): Promise<Kit> {
  return (await requisitar<{ kit: Kit }>(`/admin/kits/${id}/itens/${itemId}`, { metodo: 'DELETE' })).kit;
}

// Envia apenas a escolha do kit (sem ele, vale o padrão): itens, quantidades e preço são calculados no backend.
export async function gerarProposta(pedido: { simulacao: string; kitId?: number }): Promise<Proposta> {
  return (await requisitar<{ proposta: Proposta }>('/admin/propostas', { metodo: 'POST', corpo: pedido })).proposta;
}

export async function listarPropostas(filtro: { status?: FiltroDeStatus; pagina: number }): Promise<Pagina & { propostas: PropostaDaLista[] }> {
  return requisitar(`/admin/propostas${consulta(filtro)}`);
}

export async function buscarProposta(id: number): Promise<Proposta> {
  return (await requisitar<{ proposta: Proposta }>(`/admin/propostas/${id}`)).proposta;
}

// Toda alteração de orçamento devolve o orçamento completo, já recalculado pelo backend.
async function alterarProposta(caminho: string, metodo: string, corpo?: unknown): Promise<Proposta> {
  return (await requisitar<{ proposta: Proposta }>(`/admin/propostas/${caminho}`, { metodo, corpo })).proposta;
}

export const mudarStatusDaProposta = (id: number, status: Exclude<StatusDaProposta, 'rascunho'>) => alterarProposta(`${id}/status`, 'PATCH', { status });
export const editarProposta = (id: number, edicao: EdicaoDoRascunho) => alterarProposta(String(id), 'PATCH', edicao);
export const adicionarAjuste = (id: number, ajuste: NovoAjuste) => alterarProposta(`${id}/ajustes`, 'POST', ajuste);
export const removerAjuste = (id: number, itemId: number) => alterarProposta(`${id}/ajustes/${itemId}`, 'DELETE');
export const adicionarCondicao = (id: number, condicao: NovaCondicao) => alterarProposta(`${id}/condicoes`, 'POST', condicao);
export const removerCondicao = (id: number, itemId: number) => alterarProposta(`${id}/condicoes/${itemId}`, 'DELETE');
export const enviarProposta = (id: number) => alterarProposta(`${id}/enviar`, 'POST');
// O item incluído ou alterado passa a manual. Quantidade com fração só em produto fracionável.
export const incluirItemNaProposta = (id: number, item: { equipamentoId: number; quantidade: number }) => alterarProposta(`${id}/itens`, 'POST', item);
export const alterarItemDaProposta = (id: number, itemId: number, mudanca: { equipamentoId?: number; quantidade?: number }) => alterarProposta(`${id}/itens/${itemId}`, 'PATCH', mudanca);
export const removerItemDaProposta = (id: number, itemId: number) => alterarProposta(`${id}/itens/${itemId}`, 'DELETE');
// Descarta as edições e refaz a lista pelo kit do orçamento.
export const voltarAoKit = (id: number) => alterarProposta(`${id}/voltar-ao-kit`, 'POST');
// Sem kitId, a cópia leva a lista editada; com ele, a lista nasce do kit.
export const criarNovaVersao = (id: number, kitId?: number) => alterarProposta(`${id}/nova-versao`, 'POST', kitId === undefined ? {} : { kitId });
export const duplicarProposta = (id: number, kitId?: number) => alterarProposta(`${id}/duplicar`, 'POST', kitId === undefined ? {} : { kitId });

export async function excluirProposta(id: number): Promise<void> {
  await requisitar<void>(`/admin/propostas/${id}`, { metodo: 'DELETE' });
}

export async function buscarConfiguracao(): Promise<ConfiguracaoComercial> {
  return (await requisitar<{ configuracao: ConfiguracaoComercial }>('/admin/configuracoes-comerciais')).configuracao;
}

export async function alterarConfiguracao(mudanca: Partial<Omit<ConfiguracaoComercial, 'alteradoEm'>>): Promise<ConfiguracaoComercial> {
  return (await requisitar<{ configuracao: ConfiguracaoComercial }>('/admin/configuracoes-comerciais', { metodo: 'PATCH', corpo: mudanca })).configuracao;
}

export async function listarFormas(): Promise<FormaDePagamento[]> {
  return (await requisitar<{ formas: FormaDePagamento[] }>('/admin/formas-pagamento')).formas;
}

export async function cadastrarForma(nova: DadosDaForma & { tipo: TipoDePagamento }): Promise<FormaDePagamento> {
  return (await requisitar<{ forma: FormaDePagamento }>('/admin/formas-pagamento', { metodo: 'POST', corpo: nova })).forma;
}

export async function alterarForma(id: number, mudanca: Partial<DadosDaForma>): Promise<FormaDePagamento> {
  return (await requisitar<{ forma: FormaDePagamento }>(`/admin/formas-pagamento/${id}`, { metodo: 'PATCH', corpo: mudanca })).forma;
}

export async function listarUsuarios(): Promise<UsuarioDaEquipe[]> {
  return (await requisitar<{ usuarios: UsuarioDaEquipe[] }>('/admin/usuarios')).usuarios;
}

export async function cadastrarUsuario(novo: { nome: string; email: string; senha: string; papel: Exclude<Papel, 'admin'> }): Promise<Usuario> {
  return (await requisitar<{ usuario: Usuario }>('/admin/usuarios', { metodo: 'POST', corpo: novo })).usuario;
}

export async function alterarUsuario(id: number, mudanca: { nome?: string; email?: string; papel?: Exclude<Papel, 'admin'> }): Promise<Usuario> {
  return (await requisitar<{ usuario: Usuario }>(`/admin/usuarios/${id}`, { metodo: 'PATCH', corpo: mudanca })).usuario;
}

export async function redefinirSenha(id: number, senha: string): Promise<void> {
  await requisitar<void>(`/admin/usuarios/${id}/senha`, { metodo: 'POST', corpo: { senha } });
}

export async function excluirUsuario(id: number): Promise<void> {
  await requisitar<void>(`/admin/usuarios/${id}`, { metodo: 'DELETE' });
}

export async function listarImportacoes(): Promise<Importacao[]> {
  return (await requisitar<{ importacoes: Importacao[] }>('/admin/importacoes')).importacoes;
}

// Responde apenas quando a importação termina, o que pode levar alguns segundos.
export async function rodarImportacao(tipo: string): Promise<ExecucaoDeImportacao> {
  return (await requisitar<{ importacao: ExecucaoDeImportacao }>(`/admin/importacoes/${tipo}`, { metodo: 'POST' })).importacao;
}
