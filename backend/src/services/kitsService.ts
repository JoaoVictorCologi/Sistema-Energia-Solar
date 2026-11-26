// Kits: os produtos de uma instalação e a regra de quantidade de cada um. O kit padrão é o que o simulador público
// usa para estimar o investimento, e o orçamento nasce de um kit; módulo e inversores entram pelo dimensionamento.
import { Decimal } from 'decimal.js';
import { ErroHttp } from '../middlewares/erros.ts';
import { buscarEquipamento, type EquipamentoDeGeracao, type EquipamentoDoCatalogo } from '../repositories/equipamentosRepository.ts';
import {
  atualizarItemDoKit, atualizarKit, buscarKit, buscarKitPadrao, excluirItemDoKit, inserirItemNoKit, inserirKit, listarItensDoKit, listarKits,
  tornarKitPadrao, type ItemDoKit, type KitGravado,
} from '../repositories/kitsRepository.ts';
import type { BaseDoItemDoKit } from '../tipos/tabelas.ts';
import { ehDeGeracao } from './equipamentosDeGeracao.ts';

export type BaseDeQuantidade = Exclude<BaseDoItemDoKit, 'dimensionamento'>;

// Um kit ativo com o que o cálculo precisa: um módulo e ao menos um inversor ativos.
export interface KitCompleto {
  id: number;
  nome: string;
  modulo: EquipamentoDeGeracao;
  inversores: EquipamentoDeGeracao[];
  outros: ItemDoKit[];
}

export interface ItemComposto {
  equipamentoId: number;
  nome: string;
  unidade: string;
  quantidade: Decimal;
  precoUnitario: Decimal;
  valor: Decimal;
}

export interface ComposicaoDoKit {
  kit: string;
  itens: ItemComposto[];
  subtotal: Decimal;
  inversor: EquipamentoDeGeracao;
}

const dinheiro = (valor: Decimal) => valor.toDecimalPlaces(2).toNumber();

function kitNaoEncontrado(): ErroHttp {
  return new ErroHttp(404, 'KIT_NAO_ENCONTRADO', 'Kit não encontrado.');
}

function kitPadraoIncompleto(mensagem = 'O kit padrão precisa ter um módulo e pelo menos um inversor ativos.'): ErroHttp {
  return new ErroHttp(409, 'KIT_PADRAO_INCOMPLETO', mensagem);
}

// O simulador depende do kit padrão: um módulo e ao menos um inversor ativos.
function temModuloEInversor(itens: ItemDoKit[]): boolean {
  const ativos = itens.map(({ equipamento }) => equipamento).filter((equipamento) => equipamento.ativo);
  return ativos.some((equipamento) => equipamento.tipo === 'modulo') && ativos.some((equipamento) => equipamento.tipo === 'inversor');
}

function comoItemDaApi({ id, base, fator, equipamento }: ItemDoKit) {
  return {
    id, base, fator: fator.toNumber(),
    equipamento: {
      id: equipamento.id, tipo: equipamento.tipo, codigo: equipamento.codigo, nome: equipamento.nome, unidade: equipamento.unidade,
      potenciaW: equipamento.potenciaW?.toNumber() ?? null, preco: equipamento.preco.toNumber(), ativo: equipamento.ativo,
    },
  };
}

function comoKitDaApi(kit: KitGravado, itens: ItemDoKit[]) {
  return { ...kit, completo: temModuloEInversor(itens), itens: itens.map(comoItemDaApi) };
}

async function buscarKitComItens(id: number): Promise<{ kit: KitGravado; itens: ItemDoKit[] }> {
  const kit = await buscarKit(id);
  if (!kit) throw kitNaoEncontrado();
  return { kit, itens: await listarItensDoKit(id) };
}

export async function consultarKits() {
  return listarKits();
}

export async function detalharKit(id: number) {
  const { kit, itens } = await buscarKitComItens(id);
  return comoKitDaApi(kit, itens);
}

export async function criarKit(dados: { nome: string; descricao?: string }) {
  const kit = await inserirKit({ nome: dados.nome, descricao: dados.descricao ?? null });
  if (!kit) throw new ErroHttp(409, 'KIT_DUPLICADO', 'Já existe um kit com este nome.');
  return comoKitDaApi(kit, []);
}

// O kit padrão não sai nem é desativado: outro kit, completo, toma o lugar dele.
export async function alterarKit(id: number, mudanca: { nome?: string; descricao?: string | null; ativo?: boolean; padrao?: true }) {
  const { kit, itens } = await buscarKitComItens(id);
  if (mudanca.ativo === false && kit.padrao) throw kitPadraoIncompleto('O kit padrão não pode ser desativado: marque outro kit como padrão antes.');
  if (mudanca.padrao && !(mudanca.ativo ?? kit.ativo)) throw kitPadraoIncompleto('Ative o kit antes de torná-lo padrão.');
  if (mudanca.padrao && !temModuloEInversor(itens)) throw kitPadraoIncompleto();
  const { padrao, ...dados } = mudanca;
  const atualizado = Object.keys(dados).length > 0 ? await atualizarKit(id, dados) : kit;
  if (atualizado === null) throw new ErroHttp(409, 'KIT_DUPLICADO', 'Já existe um kit com este nome.');
  if (padrao) await tornarKitPadrao(id);
  return detalharKit(id);
}

// Módulo e inversor entram pelo dimensionamento (um módulo só, inversores de potências diferentes); os demais, por base e fator.
function regraDoItem(equipamento: EquipamentoDoCatalogo, itens: ItemDoKit[], pedido: { base?: BaseDeQuantidade; fator?: Decimal }) {
  if (!ehDeGeracao(equipamento)) {
    if (!pedido.base || !pedido.fator) {
      throw new ErroHttp(400, 'ENTRADA_INVALIDA', 'Dados inválidos. Confira os campos.', { base: 'Informe a base e o fator da quantidade.' });
    }
    return { base: pedido.base, fator: pedido.fator };
  }
  if (pedido.base || pedido.fator) {
    throw new ErroHttp(400, 'ENTRADA_INVALIDA', 'Dados inválidos. Confira os campos.', { base: 'Módulo e inversor entram pela quantidade do dimensionamento.' });
  }
  const mesmoPapel = itens.map((item) => item.equipamento).filter((outro) => outro.tipo === equipamento.tipo);
  if (equipamento.tipo === 'modulo' && mesmoPapel.length > 0) {
    throw new ErroHttp(409, 'ITEM_DUPLICADO', 'O kit já tem um módulo: retire o atual antes de incluir outro.');
  }
  if (mesmoPapel.some((outro) => outro.potenciaW?.eq(equipamento.potenciaW))) {
    throw new ErroHttp(409, 'ITEM_DUPLICADO', 'O kit já tem um inversor desta potência.');
  }
  return { base: 'dimensionamento' as const, fator: new Decimal(1) };
}

export async function incluirItem(kitId: number, pedido: { equipamentoId: number; base?: BaseDeQuantidade; fator?: Decimal }) {
  const { itens } = await buscarKitComItens(kitId);
  const equipamento = await buscarEquipamento(pedido.equipamentoId);
  if (!equipamento) throw new ErroHttp(404, 'EQUIPAMENTO_NAO_ENCONTRADO', 'Produto não encontrado.');
  if (!equipamento.ativo) throw new ErroHttp(400, 'EQUIPAMENTO_INVALIDO', 'Escolha um produto ativo.', { equipamentoId: 'Produto inativo.' });
  const regra = regraDoItem(equipamento, itens, pedido);
  if ((await inserirItemNoKit(kitId, { equipamentoId: equipamento.id, ...regra })) === null) {
    throw new ErroHttp(409, 'ITEM_DUPLICADO', 'Este produto já está no kit.');
  }
  return detalharKit(kitId);
}

export async function alterarItem(kitId: number, itemId: number, mudanca: { base?: BaseDeQuantidade; fator?: Decimal }) {
  const { itens } = await buscarKitComItens(kitId);
  const item = itens.find(({ id }) => id === itemId);
  if (!item) throw new ErroHttp(404, 'ITEM_NAO_ENCONTRADO', 'Item não encontrado neste kit.');
  if (item.base === 'dimensionamento') {
    throw new ErroHttp(400, 'ENTRADA_INVALIDA', 'Dados inválidos. Confira os campos.', { base: 'Módulo e inversor entram pela quantidade do dimensionamento.' });
  }
  await atualizarItemDoKit(kitId, itemId, mudanca);
  return detalharKit(kitId);
}

export async function removerItem(kitId: number, itemId: number) {
  const { kit, itens } = await buscarKitComItens(kitId);
  if (!itens.some(({ id }) => id === itemId)) throw new ErroHttp(404, 'ITEM_NAO_ENCONTRADO', 'Item não encontrado neste kit.');
  if (kit.padrao && !temModuloEInversor(itens.filter(({ id }) => id !== itemId))) throw kitPadraoIncompleto();
  await excluirItemDoKit(kitId, itemId);
  return detalharKit(kitId);
}

// Desativar um produto não pode deixar o kit padrão sem módulo ou sem inversor.
export async function conferirSaidaDoKitPadrao(equipamentoId: number): Promise<void> {
  const padrao = await buscarKitPadrao();
  if (!padrao) return;
  const itens = await listarItensDoKit(padrao.id);
  if (!itens.some(({ equipamento }) => equipamento.id === equipamentoId)) return;
  const semEle = itens.filter(({ equipamento }) => equipamento.id !== equipamentoId);
  if (!temModuloEInversor(semEle)) throw kitPadraoIncompleto('Este produto é o único módulo ou inversor ativo do kit padrão: troque-o no kit antes de desativar.');
}

async function completar(kit: KitGravado | undefined): Promise<KitCompleto | null> {
  if (!kit?.ativo) return null;
  const ativos = (await listarItensDoKit(kit.id)).filter(({ equipamento }) => equipamento.ativo);
  const geracao = ativos.map(({ equipamento }) => equipamento).filter(ehDeGeracao);
  const modulo = geracao.find(({ tipo }) => tipo === 'modulo');
  const inversores = geracao.filter(({ tipo }) => tipo === 'inversor');
  if (!modulo || inversores.length === 0) return null;
  return { id: kit.id, nome: kit.nome, modulo, inversores, outros: ativos.filter(({ equipamento }) => !ehDeGeracao(equipamento)) };
}

// O kit padrão com os produtos ativos; null quando falta módulo ou inversor, e o simulador fica indisponível.
export async function carregarKitDoSimulador(): Promise<KitCompleto | null> {
  return completar(await buscarKitPadrao());
}

// Para o orçamento: o kit escolhido, ou o padrão. Inexistente → 404; inativo ou sem módulo e inversor ativos → 409.
export async function carregarKitDoOrcamento(id: number | null): Promise<KitCompleto> {
  const kit = id === null ? await buscarKitPadrao() : await buscarKit(id);
  if (!kit) throw id === null ? new ErroHttp(409, 'KIT_INCOMPLETO', 'Não há kit padrão: marque um kit como padrão.') : kitNaoEncontrado();
  const completo = await completar(kit);
  if (!completo) throw new ErroHttp(409, 'KIT_INCOMPLETO', 'O kit precisa estar ativo e ter um módulo e um inversor ativos.');
  return completo;
}

// Sobe para o múltiplo de venda; sem ele, unidades inteiras, ou 2 casas quando o produto é fracionável (metro, kWp).
export function arredondarQuantidade(quantidade: Decimal, { fracionavel, multiploDeVenda }: Pick<EquipamentoDoCatalogo, 'fracionavel' | 'multiploDeVenda'>): Decimal {
  if (multiploDeVenda) return quantidade.div(multiploDeVenda).ceil().times(multiploDeVenda);
  return fracionavel ? quantidade.toDecimalPlaces(2, Decimal.ROUND_UP) : quantidade.ceil();
}

export interface SistemaDaComposicao {
  numeroModulos: number;
  kwpInstalado: Decimal;
  // Quantos inversores; no simulador, sempre 1.
  numeroInversores?: Decimal;
}

export function quantidadePelaBase(base: BaseDeQuantidade, fator: Decimal, sistema: SistemaDaComposicao): Decimal {
  const porBase: Record<BaseDeQuantidade, Decimal> = {
    por_projeto: new Decimal(1), por_modulo: new Decimal(sistema.numeroModulos), por_kwp: sistema.kwpInstalado, por_inversor: sistema.numeroInversores ?? new Decimal(1),
  };
  return fator.times(porBase[base]);
}

function itemComposto(equipamento: EquipamentoDoCatalogo, quantidade: Decimal): ItemComposto {
  return {
    equipamentoId: equipamento.id, nome: equipamento.nome, unidade: equipamento.unidade, quantidade, precoUnitario: equipamento.preco,
    valor: equipamento.preco.times(quantidade).toDecimalPlaces(2),
  };
}

// Os itens e o custo do kit para o sistema dimensionado: o inversor é o escolhido pelo dimensionamento, entre os do kit.
export function comporKit(kit: KitCompleto, sistema: SistemaDaComposicao & { inversorKw: Decimal | null }): ComposicaoDoKit {
  const inversor = kit.inversores.find((opcao) => sistema.inversorKw?.eq(opcao.potenciaW.div(1000))) ?? kit.inversores[0];
  const itens = [
    itemComposto(kit.modulo, new Decimal(sistema.numeroModulos)),
    itemComposto(inversor, new Decimal(1)),
    ...kit.outros.map(({ equipamento, base, fator }) => itemComposto(
      equipamento, arredondarQuantidade(quantidadePelaBase(base as BaseDeQuantidade, fator, sistema), equipamento),
    )),
  ];
  return { kit: kit.nome, itens, subtotal: Decimal.sum(...itens.map(({ valor }) => valor)), inversor };
}

// Para a equipe ver de onde veio o investimento estimado; nunca vai para o visitante.
export function comoComposicaoGravada(composicao: ComposicaoDoKit, margem: Decimal, investimento: Decimal) {
  return {
    kit: composicao.kit,
    itens: composicao.itens.map((item) => ({
      equipamentoId: item.equipamentoId, nome: item.nome, unidade: item.unidade, quantidade: item.quantidade.toNumber(),
      precoUnitario: dinheiro(item.precoUnitario), valor: dinheiro(item.valor),
    })),
    subtotal: dinheiro(composicao.subtotal), margem: margem.toNumber(), investimento: dinheiro(investimento),
  };
}
