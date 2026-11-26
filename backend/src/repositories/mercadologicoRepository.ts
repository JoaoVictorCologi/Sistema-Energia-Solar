// Mercadológico: a árvore de classificação dos produtos.
import { db } from '../database/conexao.ts';
import type { CategoriaProduto } from '../tipos/tabelas.ts';

export interface CategoriaGravada {
  id: number;
  paiId: number | null;
  nivel: number;
  nome: string;
  ativa: boolean;
}

const COLUNAS = ['id', 'pai_id', 'nivel', 'nome', 'ativa'] as const;
const CODIGO_DE_DUPLICADO = '23505';

const comoCategoria = (linha: Pick<CategoriaProduto, (typeof COLUNAS)[number]>): CategoriaGravada => ({
  id: linha.id, paiId: linha.pai_id, nivel: linha.nivel, nome: linha.nome, ativa: linha.ativa,
});

export async function listarCategorias(): Promise<CategoriaGravada[]> {
  const linhas = await db<CategoriaProduto>('categoria_produto').select(...COLUNAS).orderBy([{ column: 'nivel' }, { column: 'nome' }]);
  return linhas.map(comoCategoria);
}

export async function buscarCategoria(id: number): Promise<CategoriaGravada | undefined> {
  const linha = await db<CategoriaProduto>('categoria_produto').select(...COLUNAS).where({ id }).first();
  return linha && comoCategoria(linha);
}

export async function existeSubcategoria(id: number, somenteAtivas: boolean): Promise<boolean> {
  const consulta = db<CategoriaProduto>('categoria_produto').select('id').where({ pai_id: id });
  if (somenteAtivas) consulta.where({ ativa: true });
  return (await consulta.first()) !== undefined;
}

// Devolve null se o nome já existe sob o mesmo pai.
export async function inserirCategoria(dados: { paiId: number | null; nivel: number; nome: string }): Promise<CategoriaGravada | null> {
  try {
    const [linha] = await db<CategoriaProduto>('categoria_produto').insert({ pai_id: dados.paiId, nivel: dados.nivel, nome: dados.nome }).returning([...COLUNAS]);
    return comoCategoria(linha);
  } catch (erro) {
    if ((erro as { code?: string }).code === CODIGO_DE_DUPLICADO) return null;
    throw erro;
  }
}

// undefined: não existe; null: o nome novo já existe sob o mesmo pai.
export async function atualizarCategoria(id: number, mudanca: { nome?: string; ativa?: boolean }): Promise<CategoriaGravada | null | undefined> {
  try {
    const [linha] = await db<CategoriaProduto>('categoria_produto').where({ id }).update({ ...mudanca, atualizado_em: new Date() }).returning([...COLUNAS]);
    return linha && comoCategoria(linha);
  } catch (erro) {
    if ((erro as { code?: string }).code === CODIGO_DE_DUPLICADO) return null;
    throw erro;
  }
}
