// Kits: os produtos de uma instalação e a regra de quantidade de cada um.
import { Decimal } from 'decimal.js';
import { db } from '../database/conexao.ts';
import type { BaseDoItemDoKit, Equipamento, Kit, KitItem } from '../tipos/tabelas.ts';
import { COLUNAS_DO_EQUIPAMENTO, comoEquipamento, type EquipamentoDoCatalogo } from './equipamentosRepository.ts';

export interface KitGravado {
  id: number;
  nome: string;
  descricao: string | null;
  padrao: boolean;
  ativo: boolean;
}

export interface ItemDoKit {
  id: number;
  base: BaseDoItemDoKit;
  fator: Decimal;
  equipamento: EquipamentoDoCatalogo;
}

const COLUNAS = ['id', 'nome', 'descricao', 'padrao', 'ativo'] as const;
const CODIGO_DE_DUPLICADO = '23505';

const comoKit = (linha: Pick<Kit, (typeof COLUNAS)[number]>): KitGravado => ({
  id: linha.id, nome: linha.nome, descricao: linha.descricao, padrao: linha.padrao, ativo: linha.ativo,
});

async function semDuplicado<T>(gravar: () => Promise<T>): Promise<T | null> {
  try {
    return await gravar();
  } catch (erro) {
    if ((erro as { code?: string }).code === CODIGO_DE_DUPLICADO) return null;
    throw erro;
  }
}

export async function listarKits(): Promise<KitGravado[]> {
  return (await db<Kit>('kit').select(...COLUNAS).orderBy([{ column: 'padrao', order: 'desc' }, { column: 'nome' }])).map(comoKit);
}

export async function buscarKit(id: number): Promise<KitGravado | undefined> {
  const linha = await db<Kit>('kit').select(...COLUNAS).where({ id }).first();
  return linha && comoKit(linha);
}

export async function buscarKitPadrao(): Promise<KitGravado | undefined> {
  const linha = await db<Kit>('kit').select(...COLUNAS).where({ padrao: true, ativo: true }).first();
  return linha && comoKit(linha);
}

export async function listarItensDoKit(kitId: number): Promise<ItemDoKit[]> {
  const linhas = await db<KitItem>('kit_item')
    .join<Equipamento>('equipamento', 'equipamento.id', 'kit_item.equipamento_id')
    .where('kit_item.kit_id', kitId)
    .select('kit_item.id as item_id', 'kit_item.base', 'kit_item.fator', ...COLUNAS_DO_EQUIPAMENTO.map((coluna) => `equipamento.${coluna}`))
    .orderBy([{ column: 'equipamento.tipo' }, { column: 'equipamento.potencia_w' }, { column: 'equipamento.nome' }]);
  return linhas.map((linha: Equipamento & { item_id: number; base: BaseDoItemDoKit; fator: string }) => ({
    id: linha.item_id, base: linha.base, fator: new Decimal(linha.fator), equipamento: comoEquipamento(linha),
  }));
}

// Devolve null se o nome já existe.
export async function inserirKit(dados: { nome: string; descricao: string | null }): Promise<KitGravado | null> {
  return semDuplicado(async () => comoKit((await db<Kit>('kit').insert(dados).returning([...COLUNAS]))[0]));
}

// undefined: não existe; null: o nome novo já é de outro kit.
export async function atualizarKit(id: number, mudanca: { nome?: string; descricao?: string | null; ativo?: boolean }): Promise<KitGravado | null | undefined> {
  return semDuplicado(async () => {
    const [linha] = await db<Kit>('kit').where({ id }).update({ ...mudanca, atualizado_em: new Date() }).returning([...COLUNAS]);
    return linha && comoKit(linha);
  });
}

// Troca o kit padrão numa transação: o índice único não deixa dois ao mesmo tempo.
export async function tornarKitPadrao(id: number): Promise<KitGravado> {
  return db.transaction(async (transacao) => {
    const agora = new Date();
    await transacao<Kit>('kit').where({ padrao: true }).whereNot({ id }).update({ padrao: false, atualizado_em: agora });
    const [linha] = await transacao<Kit>('kit').where({ id }).update({ padrao: true, atualizado_em: agora }).returning([...COLUNAS]);
    return comoKit(linha);
  });
}

// Devolve null se o produto já está no kit.
export async function inserirItemNoKit(kitId: number, dados: { equipamentoId: number; base: BaseDoItemDoKit; fator: Decimal }): Promise<number | null> {
  return semDuplicado(async () => {
    const [{ id }] = await db<KitItem>('kit_item')
      .insert({ kit_id: kitId, equipamento_id: dados.equipamentoId, base: dados.base, fator: dados.fator.toString() })
      .returning('id');
    return id;
  });
}

export async function atualizarItemDoKit(kitId: number, itemId: number, mudanca: { base?: BaseDoItemDoKit; fator?: Decimal }): Promise<boolean> {
  const alteradas = await db<KitItem>('kit_item').where({ id: itemId, kit_id: kitId }).update({
    ...(mudanca.base && { base: mudanca.base }), ...(mudanca.fator && { fator: mudanca.fator.toString() }), atualizado_em: new Date(),
  });
  return alteradas > 0;
}

export async function excluirItemDoKit(kitId: number, itemId: number): Promise<boolean> {
  return (await db<KitItem>('kit_item').where({ id: itemId, kit_id: kitId }).del()) > 0;
}
