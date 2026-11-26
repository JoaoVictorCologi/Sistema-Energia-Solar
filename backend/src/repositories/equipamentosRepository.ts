// Cadastro de produtos e serviços com preço: módulos, inversores, materiais e serviços.
import { Decimal } from 'decimal.js';
import { db } from '../database/conexao.ts';
import type { EspecificacaoDoProduto, Equipamento, TipoDeEquipamento } from '../tipos/tabelas.ts';

export interface EquipamentoDoCatalogo {
  id: number;
  tipo: TipoDeEquipamento;
  codigo: string | null;
  nome: string;
  categoriaId: number;
  fabricante: string | null;
  modelo: string | null;
  unidade: string;
  fracionavel: boolean;
  multiploDeVenda: Decimal | null;
  potenciaW: Decimal | null;
  degradacaoAnual: Decimal | null;
  registroInmetro: string | null;
  especificacoes: EspecificacaoDoProduto[];
  preco: Decimal;
  ativo: boolean;
}

// Módulo e inversor: o que o dimensionamento usa, sempre com fabricante, modelo e potência (o banco garante).
export type EquipamentoDeGeracao = EquipamentoDoCatalogo & { tipo: 'modulo' | 'inversor'; fabricante: string; modelo: string; potenciaW: Decimal };

export type DadosDoEquipamento = Omit<EquipamentoDoCatalogo, 'id' | 'ativo'>;

export interface MudancaDoEquipamento {
  nome?: string;
  codigo?: string | null;
  categoriaId?: number;
  unidade?: string;
  fracionavel?: boolean;
  multiploDeVenda?: Decimal | null;
  registroInmetro?: string | null;
  especificacoes?: EspecificacaoDoProduto[];
  preco?: Decimal;
  ativo?: boolean;
}

export interface FiltroDeEquipamentos {
  tipo?: TipoDeEquipamento;
  categoriaId?: number;
}

export const COLUNAS_DO_EQUIPAMENTO = [
  'id', 'tipo', 'codigo', 'nome', 'categoria_id', 'fabricante', 'modelo', 'unidade', 'fracionavel', 'multiplo_venda', 'potencia_w', 'degradacao_anual',
  'registro_inmetro', 'especificacoes', 'preco', 'ativo',
] as const;
// Violação de chave única no PostgreSQL.
const CODIGO_DE_DUPLICADO = '23505';

const decimalOuNulo = (valor: string | null) => (valor === null ? null : new Decimal(valor));

export function comoEquipamento(linha: Pick<Equipamento, (typeof COLUNAS_DO_EQUIPAMENTO)[number]>): EquipamentoDoCatalogo {
  return {
    id: linha.id, tipo: linha.tipo, codigo: linha.codigo, nome: linha.nome, categoriaId: linha.categoria_id, fabricante: linha.fabricante, modelo: linha.modelo,
    unidade: linha.unidade, fracionavel: linha.fracionavel, multiploDeVenda: decimalOuNulo(linha.multiplo_venda), potenciaW: decimalOuNulo(linha.potencia_w),
    degradacaoAnual: decimalOuNulo(linha.degradacao_anual), registroInmetro: linha.registro_inmetro, especificacoes: linha.especificacoes,
    preco: new Decimal(linha.preco), ativo: linha.ativo,
  };
}

function comoLinha(dados: Partial<DadosDoEquipamento>) {
  return {
    ...(dados.tipo !== undefined && { tipo: dados.tipo }),
    ...(dados.codigo !== undefined && { codigo: dados.codigo }),
    ...(dados.nome !== undefined && { nome: dados.nome }),
    ...(dados.categoriaId !== undefined && { categoria_id: dados.categoriaId }),
    ...(dados.fabricante !== undefined && { fabricante: dados.fabricante }),
    ...(dados.modelo !== undefined && { modelo: dados.modelo }),
    ...(dados.unidade !== undefined && { unidade: dados.unidade }),
    ...(dados.fracionavel !== undefined && { fracionavel: dados.fracionavel }),
    ...(dados.multiploDeVenda !== undefined && { multiplo_venda: dados.multiploDeVenda?.toString() ?? null }),
    ...(dados.potenciaW !== undefined && { potencia_w: dados.potenciaW?.toString() ?? null }),
    ...(dados.degradacaoAnual !== undefined && { degradacao_anual: dados.degradacaoAnual?.toString() ?? null }),
    ...(dados.registroInmetro !== undefined && { registro_inmetro: dados.registroInmetro }),
    // O driver gravaria a lista como array do PostgreSQL: vai como JSON.
    ...(dados.especificacoes !== undefined && { especificacoes: db.raw('?::jsonb', [JSON.stringify(dados.especificacoes)]) }),
    ...(dados.preco !== undefined && { preco: dados.preco.toString() }),
  };
}

export async function listarEquipamentos(filtro: FiltroDeEquipamentos = {}): Promise<EquipamentoDoCatalogo[]> {
  const consulta = db<Equipamento>('equipamento').select(...COLUNAS_DO_EQUIPAMENTO)
    .orderBy([{ column: 'tipo' }, { column: 'potencia_w' }, { column: 'nome' }, { column: 'id' }]);
  if (filtro.tipo) consulta.where({ tipo: filtro.tipo });
  if (filtro.categoriaId) consulta.where({ categoria_id: filtro.categoriaId });
  return (await consulta).map(comoEquipamento);
}

export async function buscarEquipamento(id: number): Promise<EquipamentoDoCatalogo | undefined> {
  const linha = await db<Equipamento>('equipamento').select(...COLUNAS_DO_EQUIPAMENTO).where({ id }).first();
  return linha && comoEquipamento(linha);
}

// Devolve null se o código, ou o tipo com fabricante e modelo, já existe.
export async function inserirEquipamento(dados: DadosDoEquipamento): Promise<EquipamentoDoCatalogo | null> {
  try {
    const [linha] = await db<Equipamento>('equipamento').insert(comoLinha(dados)).returning([...COLUNAS_DO_EQUIPAMENTO]);
    return comoEquipamento(linha);
  } catch (erro) {
    if ((erro as { code?: string }).code === CODIGO_DE_DUPLICADO) return null;
    throw erro;
  }
}

// undefined: não existe; null: o código novo já é de outro produto.
export async function atualizarEquipamento(id: number, mudanca: MudancaDoEquipamento): Promise<EquipamentoDoCatalogo | null | undefined> {
  try {
    const [linha] = await db<Equipamento>('equipamento')
      .where({ id })
      .update({ ...comoLinha(mudanca), ...(mudanca.ativo !== undefined && { ativo: mudanca.ativo }), atualizado_em: new Date() })
      .returning([...COLUNAS_DO_EQUIPAMENTO]);
    return linha && comoEquipamento(linha);
  } catch (erro) {
    if ((erro as { code?: string }).code === CODIGO_DE_DUPLICADO) return null;
    throw erro;
  }
}

export async function existeProdutoNaCategoria(categoriaId: number, somenteAtivos: boolean): Promise<boolean> {
  const consulta = db<Equipamento>('equipamento').select('id').where({ categoria_id: categoriaId });
  if (somenteAtivos) consulta.where({ ativo: true });
  return (await consulta.first()) !== undefined;
}
