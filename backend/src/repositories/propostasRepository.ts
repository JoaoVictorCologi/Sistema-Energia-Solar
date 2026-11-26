// Orçamentos. Toda gravação que envolve mais de uma tabela roda numa transação, com o cálculo dentro dela.
import { Decimal } from 'decimal.js';
import type { Knex } from 'knex';
import { db } from '../database/conexao.ts';
import type {
  BaseDoItemDoKit, Cliente, Equipamento, ModoDoAjuste, OrigemDoItem, Proposta, PropostaAjuste, PropostaCondicao, PropostaEvento, PropostaItem, StatusDaProposta,
  TipoDeAjuste, TipoDePagamento, Usuario,
} from '../tipos/tabelas.ts';
import { COLUNAS_DO_EQUIPAMENTO, comoEquipamento, type EquipamentoDoCatalogo } from './equipamentosRepository.ts';

// O kit de origem (para "voltar ao kit") e a revisão do operador.
export interface EscolhasDaProposta {
  kitId: number | null;
  revisao?: Record<string, unknown>;
}

// Item do kit: a quantidade sai da regra a cada cálculo. Item manual: a quantidade é a informada.
export interface NovoItem {
  equipamentoId: number;
  origem: OrigemDoItem;
  base: BaseDoItemDoKit | null;
  fator: Decimal | null;
  quantidade: Decimal | null;
}

// O produto vem como está no cadastro agora: o rascunho usa o preço do dia, e o envio congela no snapshot.
export interface ItemDoRascunho extends Omit<NovoItem, 'equipamentoId'> {
  id: number;
  equipamento: EquipamentoDoCatalogo;
}

export interface AjusteGravado {
  id: number;
  tipo: TipoDeAjuste;
  descricao: string;
  modo: ModoDoAjuste;
  valor: Decimal;
  justificativa: string | null;
}

export type NovoAjuste = Omit<AjusteGravado, 'id'>;

export interface CondicaoGravada {
  id: number;
  formaPagamentoId: number;
  nome: string;
  tipo: TipoDePagamento;
  taxaMensal: Decimal;
  descontoAvista: Decimal;
  entradaMinima: Decimal;
  // Vazia: a entrada mínima da forma.
  entrada: Decimal | null;
  parcelas: number;
  carenciaDias: number;
}

export type NovaCondicao = Omit<CondicaoGravada, 'id'>;

export interface EstadoDoRascunho {
  escolhas: EscolhasDaProposta;
  itens: ItemDoRascunho[];
  ajustes: AjusteGravado[];
  condicoes: CondicaoGravada[];
}

export interface PropostaCalculada {
  investimento: Decimal;
  validaAte: string;
  snapshot: unknown;
}

// Calcula com o estado lido dentro da transação; um erro aqui desfaz a alteração inteira.
export type Calculo = (estado: EstadoDoRascunho) => PropostaCalculada;

export interface Evento {
  usuarioId: number | null;
  tipo: string;
  descricao: string;
  justificativa?: string | null;
}

export interface PropostaGravada {
  id: number;
  clienteId: number;
  simulacaoId: number;
  status: StatusDaProposta;
  investimento: Decimal;
  validaAte: string;
  snapshot: unknown;
  escolhas: EscolhasDaProposta;
  versao: number;
  propostaRaizId: number | null;
  observacoes: string | null;
  criadoEm: Date;
}

export interface PropostaDaLista {
  id: number;
  clienteId: number;
  clienteNome: string;
  status: StatusDaProposta;
  investimento: Decimal;
  validaAte: string;
  versao: number;
  criadoEm: Date;
}

export interface FiltroDePropostas {
  status?: StatusDaProposta;
  // Enviadas com a validade vencida: o status segue "enviada" no banco, a data é que define.
  vencidasEm?: string;
  clienteId?: number;
  pagina: number;
  porPagina: number;
}

const COLUNAS_DA_PROPOSTA = [
  'id', 'cliente_id', 'simulacao_id', 'status', 'investimento', 'valida_ate', 'snapshot', 'escolhas', 'versao', 'proposta_raiz_id', 'observacoes', 'criado_em',
] as const;
const COLUNAS_DA_LISTA = [
  'proposta.id', 'proposta.cliente_id', 'proposta.status', 'proposta.investimento', 'proposta.valida_ate', 'proposta.versao', 'proposta.criado_em', 'cliente.nome',
];

function comoProposta(linha: Pick<Proposta, (typeof COLUNAS_DA_PROPOSTA)[number]>): PropostaGravada {
  return {
    id: linha.id, clienteId: linha.cliente_id, simulacaoId: linha.simulacao_id, status: linha.status, investimento: new Decimal(linha.investimento),
    validaAte: linha.valida_ate, snapshot: linha.snapshot, escolhas: linha.escolhas as EscolhasDaProposta, versao: linha.versao,
    propostaRaizId: linha.proposta_raiz_id, observacoes: linha.observacoes, criadoEm: linha.criado_em,
  };
}

const COLUNAS_DO_AJUSTE = ['id', 'tipo', 'descricao', 'modo', 'valor', 'justificativa'] as const;
const COLUNAS_DA_CONDICAO = [
  'id', 'forma_pagamento_id', 'nome', 'tipo', 'taxa_mensal', 'desconto_avista', 'entrada_minima', 'entrada', 'parcelas', 'carencia_dias',
] as const;
const COLUNAS_DO_ITEM = ['equipamento_id', 'origem', 'base', 'fator', 'quantidade'] as const;

function comoAjuste(linha: Pick<PropostaAjuste, (typeof COLUNAS_DO_AJUSTE)[number]>): AjusteGravado {
  return { id: linha.id, tipo: linha.tipo, descricao: linha.descricao, modo: linha.modo, valor: new Decimal(linha.valor), justificativa: linha.justificativa };
}

function comoCondicao(linha: Pick<PropostaCondicao, (typeof COLUNAS_DA_CONDICAO)[number]>): CondicaoGravada {
  return {
    id: linha.id, formaPagamentoId: linha.forma_pagamento_id, nome: linha.nome, tipo: linha.tipo, taxaMensal: new Decimal(linha.taxa_mensal),
    descontoAvista: new Decimal(linha.desconto_avista), entradaMinima: new Decimal(linha.entrada_minima),
    entrada: linha.entrada === null ? null : new Decimal(linha.entrada), parcelas: linha.parcelas, carenciaDias: linha.carencia_dias,
  };
}

async function inserirEvento(transacao: Knex.Transaction, propostaId: number, evento: Evento): Promise<void> {
  await transacao<PropostaEvento>('proposta_evento').insert({
    proposta_id: propostaId, usuario_id: evento.usuarioId, tipo: evento.tipo, descricao: evento.descricao, justificativa: evento.justificativa ?? null,
  });
}

async function inserirAjuste(transacao: Knex.Transaction, propostaId: number, ajuste: NovoAjuste, usuarioId: number | null): Promise<void> {
  await transacao<PropostaAjuste>('proposta_ajuste').insert({
    proposta_id: propostaId, tipo: ajuste.tipo, descricao: ajuste.descricao, modo: ajuste.modo, valor: ajuste.valor.toString(), justificativa: ajuste.justificativa, criado_por: usuarioId,
  });
}

async function inserirCondicao(transacao: Knex.Transaction, propostaId: number, condicao: NovaCondicao, usuarioId: number | null): Promise<void> {
  await transacao<PropostaCondicao>('proposta_condicao').insert({
    proposta_id: propostaId, forma_pagamento_id: condicao.formaPagamentoId, nome: condicao.nome, tipo: condicao.tipo, taxa_mensal: condicao.taxaMensal.toString(),
    desconto_avista: condicao.descontoAvista.toString(), entrada_minima: condicao.entradaMinima.toString(), entrada: condicao.entrada?.toString() ?? null,
    parcelas: condicao.parcelas, carencia_dias: condicao.carenciaDias, criado_por: usuarioId,
  });
}

async function inserirItem(transacao: Knex.Transaction, propostaId: number, item: NovoItem, usuarioId: number | null): Promise<void> {
  await transacao<PropostaItem>('proposta_item').insert({
    proposta_id: propostaId, equipamento_id: item.equipamentoId, origem: item.origem, base: item.base, fator: item.fator?.toString() ?? null,
    quantidade: item.quantidade?.toString() ?? null, criado_por: usuarioId,
  });
}

// Os itens com o produto do cadastro, travado até o fim da transação para o preço não mudar no meio do cálculo.
async function lerItens(transacao: Knex.Transaction, propostaId: number): Promise<ItemDoRascunho[]> {
  const linhas = await transacao<PropostaItem>('proposta_item')
    .join<Equipamento>('equipamento', 'equipamento.id', 'proposta_item.equipamento_id')
    .where('proposta_item.proposta_id', propostaId)
    .select('proposta_item.id as item_id', 'proposta_item.origem', 'proposta_item.base', 'proposta_item.fator', 'proposta_item.quantidade',
      ...COLUNAS_DO_EQUIPAMENTO.map((coluna) => `equipamento.${coluna}`))
    .orderBy('proposta_item.id')
    .forShare();
  return linhas.map((linha: Equipamento & Pick<PropostaItem, 'origem' | 'base' | 'fator' | 'quantidade'> & { item_id: number }) => ({
    id: linha.item_id, origem: linha.origem, base: linha.base, fator: linha.fator === null ? null : new Decimal(linha.fator),
    quantidade: linha.quantidade === null ? null : new Decimal(linha.quantidade), equipamento: comoEquipamento(linha),
  }));
}

// Preço calculado e gravado na mesma transação, com os produtos travados.
async function recalcular(transacao: Knex.Transaction, propostaId: number, escolhas: EscolhasDaProposta, calcular: Calculo): Promise<PropostaCalculada> {
  const ajustes = await transacao<PropostaAjuste>('proposta_ajuste').select(...COLUNAS_DO_AJUSTE).where({ proposta_id: propostaId }).orderBy('id');
  const condicoes = await transacao<PropostaCondicao>('proposta_condicao').select(...COLUNAS_DA_CONDICAO).where({ proposta_id: propostaId }).orderBy('id');
  return calcular({ escolhas, itens: await lerItens(transacao, propostaId), ajustes: ajustes.map(comoAjuste), condicoes: condicoes.map(comoCondicao) });
}

async function gravarCalculo(transacao: Knex.Transaction, propostaId: number, calculada: PropostaCalculada, outros: Partial<Proposta> = {}): Promise<void> {
  await transacao<Proposta>('proposta').where({ id: propostaId }).update({
    ...outros, investimento: calculada.investimento.toString(), valida_ate: calculada.validaAte, snapshot: JSON.stringify(calculada.snapshot), atualizado_em: new Date(),
  });
}

export interface NovoRascunho {
  clienteId: number;
  simulacaoId: number;
  escolhas: EscolhasDaProposta;
  versao: number;
  raizId: number | null;
  observacoes: string | null;
  validaAte: string;
  // Itens novos (do kit); sem eles, a cópia traz os itens da proposta de origem.
  itens?: NovoItem[];
  // Nova versão ou duplicação: traz os ajustes e as condições da proposta de origem.
  copiarDe?: number;
  evento: Evento;
}

async function copiarDaOrigem(transacao: Knex.Transaction, origemId: number, destinoId: number, copiarItens: boolean, usuarioId: number | null): Promise<void> {
  const ajustes = await transacao<PropostaAjuste>('proposta_ajuste').select(...COLUNAS_DO_AJUSTE).where({ proposta_id: origemId }).orderBy('id');
  for (const ajuste of ajustes) await inserirAjuste(transacao, destinoId, comoAjuste(ajuste), usuarioId);
  const condicoes = await transacao<PropostaCondicao>('proposta_condicao').select(...COLUNAS_DA_CONDICAO).where({ proposta_id: origemId }).orderBy('id');
  for (const condicao of condicoes) await inserirCondicao(transacao, destinoId, comoCondicao(condicao), usuarioId);
  if (!copiarItens) return;
  const itens = await transacao<PropostaItem>('proposta_item').select(...COLUNAS_DO_ITEM).where({ proposta_id: origemId }).orderBy('id');
  for (const item of itens) {
    await inserirItem(transacao, destinoId, {
      equipamentoId: item.equipamento_id, origem: item.origem, base: item.base, fator: item.fator === null ? null : new Decimal(item.fator),
      quantidade: item.quantidade === null ? null : new Decimal(item.quantidade),
    }, usuarioId);
  }
}

export async function criarRascunho(dados: NovoRascunho, calcular: Calculo): Promise<number> {
  return db.transaction(async (transacao) => {
    // O snapshot só existe depois do cálculo, que precisa dos itens já ligados a esta proposta.
    const [{ id }] = await transacao<Proposta>('proposta').insert({
      cliente_id: dados.clienteId, simulacao_id: dados.simulacaoId, status: 'rascunho', investimento: '0', valida_ate: dados.validaAte, snapshot: '{}',
      escolhas: JSON.stringify(dados.escolhas), versao: dados.versao, proposta_raiz_id: dados.raizId, observacoes: dados.observacoes, criada_por: dados.evento.usuarioId,
    }).returning('id');
    if (dados.copiarDe) await copiarDaOrigem(transacao, dados.copiarDe, id, !dados.itens, dados.evento.usuarioId);
    for (const item of dados.itens ?? []) await inserirItem(transacao, id, item, dados.evento.usuarioId);
    await gravarCalculo(transacao, id, await recalcular(transacao, id, dados.escolhas, calcular));
    await inserirEvento(transacao, id, dados.evento);
    return id;
  });
}

export interface MudancaNoRascunho {
  escolhas?: EscolhasDaProposta;
  observacoes?: string | null;
  novoItem?: NovoItem;
  // O item editado passa a manual, com a quantidade e o produto informados.
  alterarItem?: { id: number; equipamentoId: number; quantidade: Decimal };
  removerItemId?: number;
  // Trocar o kit ou voltar a ele: a lista inteira é refeita.
  substituirItens?: NovoItem[];
  novoAjuste?: NovoAjuste;
  removerAjusteId?: number;
  novaCondicao?: NovaCondicao;
  removerCondicaoId?: number;
  enviar?: boolean;
  evento: Evento;
}

export type ResultadoDaMudanca = 'alterada' | 'nao_encontrada' | 'congelada' | 'item_nao_encontrado' | 'item_duplicado';

// Violação de chave única: o mesmo produto duas vezes no orçamento.
const CODIGO_DE_DUPLICADO = '23505';

async function aplicarNosItens(transacao: Knex.Transaction, id: number, mudanca: MudancaNoRascunho): Promise<boolean> {
  const { usuarioId } = mudanca.evento;
  if (mudanca.substituirItens) {
    await transacao<PropostaItem>('proposta_item').where({ proposta_id: id }).del();
    for (const item of mudanca.substituirItens) await inserirItem(transacao, id, item, usuarioId);
  }
  if (mudanca.novoItem) await inserirItem(transacao, id, mudanca.novoItem, usuarioId);
  if (mudanca.alterarItem) {
    const { id: itemId, equipamentoId, quantidade } = mudanca.alterarItem;
    const alteradas = await transacao<PropostaItem>('proposta_item').where({ id: itemId, proposta_id: id }).update({
      equipamento_id: equipamentoId, origem: 'manual', base: null, fator: null, quantidade: quantidade.toString(), atualizado_em: new Date(),
    });
    if (alteradas === 0) return false;
  }
  if (mudanca.removerItemId && (await transacao<PropostaItem>('proposta_item').where({ id: mudanca.removerItemId, proposta_id: id }).del()) === 0) return false;
  return true;
}

async function aplicarItens(transacao: Knex.Transaction, id: number, mudanca: MudancaNoRascunho): Promise<boolean> {
  const { usuarioId } = mudanca.evento;
  if (!(await aplicarNosItens(transacao, id, mudanca))) return false;
  if (mudanca.novoAjuste) await inserirAjuste(transacao, id, mudanca.novoAjuste, usuarioId);
  if (mudanca.novaCondicao) await inserirCondicao(transacao, id, mudanca.novaCondicao, usuarioId);
  if (mudanca.removerAjusteId && (await transacao<PropostaAjuste>('proposta_ajuste').where({ id: mudanca.removerAjusteId, proposta_id: id }).del()) === 0) return false;
  if (mudanca.removerCondicaoId && (await transacao<PropostaCondicao>('proposta_condicao').where({ id: mudanca.removerCondicaoId, proposta_id: id }).del()) === 0) return false;
  return true;
}

// Só o rascunho muda. A linha fica travada até o fim: duas alterações ao mesmo tempo não se atropelam.
// Produto repetido na lista desfaz a transação inteira.
export async function alterarRascunho(id: number, mudanca: MudancaNoRascunho, calcular: Calculo): Promise<ResultadoDaMudanca> {
  try {
    return await gravarMudanca(id, mudanca, calcular);
  } catch (erro) {
    if ((erro as { code?: string }).code === CODIGO_DE_DUPLICADO) return 'item_duplicado';
    throw erro;
  }
}

async function gravarMudanca(id: number, mudanca: MudancaNoRascunho, calcular: Calculo): Promise<ResultadoDaMudanca> {
  return db.transaction(async (transacao) => {
    const atual = await transacao<Proposta>('proposta').select('status', 'escolhas').where({ id }).forUpdate().first();
    if (!atual) return 'nao_encontrada';
    if (atual.status !== 'rascunho') return 'congelada';
    if (!(await aplicarItens(transacao, id, mudanca))) return 'item_nao_encontrado';

    const escolhas = mudanca.escolhas ?? (atual.escolhas as EscolhasDaProposta);
    await gravarCalculo(transacao, id, await recalcular(transacao, id, escolhas, calcular), {
      escolhas: JSON.stringify(escolhas),
      ...(mudanca.observacoes !== undefined && { observacoes: mudanca.observacoes }),
      ...(mudanca.enviar && { status: 'enviada' as const }),
    });
    await inserirEvento(transacao, id, mudanca.evento);
    return 'alterada';
  });
}

export async function atualizarStatusDaProposta(id: number, status: StatusDaProposta, evento: Evento): Promise<void> {
  await db.transaction(async (transacao) => {
    await transacao<Proposta>('proposta').where({ id }).update({ status, atualizado_em: new Date() });
    await inserirEvento(transacao, id, evento);
  });
}

// Só rascunho: orçamento enviado fica no histórico. Itens, ajustes, condições e eventos vão junto (cascade).
export async function excluirRascunho(id: number): Promise<boolean> {
  return (await db<Proposta>('proposta').where({ id, status: 'rascunho' }).del()) > 0;
}

export async function buscarProposta(id: number): Promise<PropostaGravada | undefined> {
  const linha = await db<Proposta>('proposta').select(...COLUNAS_DA_PROPOSTA).where({ id }).first();
  return linha && comoProposta(linha);
}

// Todos os orçamentos do cliente, com todas as versões e sem paginação: a exportação dos dados do titular.
export async function listarPropostasDoCliente(clienteId: number): Promise<PropostaGravada[]> {
  const linhas = await db<Proposta>('proposta').select(...COLUNAS_DA_PROPOSTA).where({ cliente_id: clienteId }).orderBy('criado_em').orderBy('id');
  return linhas.map(comoProposta);
}

export interface VersaoDaProposta {
  id: number;
  versao: number;
  status: StatusDaProposta;
  investimento: Decimal;
  validaAte: string;
  criadoEm: Date;
}

// A primeira versão e as que apontam para ela.
export async function listarVersoes(raizId: number): Promise<VersaoDaProposta[]> {
  const linhas = await db<Proposta>('proposta')
    .select('id', 'versao', 'status', 'investimento', 'valida_ate', 'criado_em')
    .where((condicao) => condicao.where({ id: raizId }).orWhere({ proposta_raiz_id: raizId }))
    .orderBy('versao');
  return linhas.map((linha) => ({ id: linha.id, versao: linha.versao, status: linha.status, investimento: new Decimal(linha.investimento), validaAte: linha.valida_ate, criadoEm: linha.criado_em }));
}

export interface EventoDaProposta {
  tipo: string;
  descricao: string;
  justificativa: string | null;
  usuario: string | null;
  criadoEm: Date;
}

export async function listarEventos(propostaId: number): Promise<EventoDaProposta[]> {
  const linhas: (Pick<PropostaEvento, 'tipo' | 'descricao' | 'justificativa' | 'criado_em'> & { nome: Usuario['nome'] | null })[] = await db<PropostaEvento>('proposta_evento')
    .leftJoin('usuario', 'usuario.id', 'proposta_evento.usuario_id')
    .where('proposta_evento.proposta_id', propostaId)
    .select('proposta_evento.tipo', 'proposta_evento.descricao', 'proposta_evento.justificativa', 'proposta_evento.criado_em', 'usuario.nome')
    .orderBy('proposta_evento.id');
  return linhas.map((linha) => ({ tipo: linha.tipo, descricao: linha.descricao, justificativa: linha.justificativa, usuario: linha.nome, criadoEm: linha.criado_em }));
}

function comoPropostaDaLista(linha: Pick<Proposta, 'id' | 'cliente_id' | 'status' | 'investimento' | 'valida_ate' | 'versao' | 'criado_em'> & Pick<Cliente, 'nome'>): PropostaDaLista {
  return {
    id: linha.id, clienteId: linha.cliente_id, clienteNome: linha.nome, status: linha.status,
    investimento: new Decimal(linha.investimento), validaAte: linha.valida_ate, versao: linha.versao, criadoEm: linha.criado_em,
  };
}

function filtrarPropostas(consulta: Knex.QueryBuilder, { status, vencidasEm, clienteId }: FiltroDePropostas): void {
  if (status) consulta.where('proposta.status', status);
  if (vencidasEm) consulta.where('proposta.status', 'enviada').where('proposta.valida_ate', '<', vencidasEm);
  if (clienteId) consulta.where('proposta.cliente_id', clienteId);
}

export async function listarPropostas(filtro: FiltroDePropostas): Promise<{ propostas: PropostaDaLista[]; total: number }> {
  const [linhas, contagem] = await Promise.all([
    db<Proposta>('proposta').join('cliente', 'cliente.id', 'proposta.cliente_id').modify(filtrarPropostas, filtro)
      .select(...COLUNAS_DA_LISTA).orderBy('proposta.criado_em', 'desc').orderBy('proposta.id', 'desc')
      .limit(filtro.porPagina).offset((filtro.pagina - 1) * filtro.porPagina),
    db<Proposta>('proposta').modify(filtrarPropostas, filtro).count<{ total: string }[]>({ total: '*' }),
  ]);
  return { propostas: linhas.map(comoPropostaDaLista), total: Number(contagem[0].total) };
}

// Status sem nenhuma proposta não vem na consulta, por isso a contagem começa em zero.
export async function contarPropostasPorStatus(): Promise<Record<StatusDaProposta, number>> {
  const linhas = await db<Proposta>('proposta').select('status').count<{ status: StatusDaProposta; total: string }[]>({ total: '*' }).groupBy('status');
  const contagem: Record<StatusDaProposta, number> = { rascunho: 0, enviada: 0, aceita: 0, recusada: 0 };
  for (const { status, total } of linhas) contagem[status] = Number(total);
  return contagem;
}
