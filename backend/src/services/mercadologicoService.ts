// Mercadológico: árvore de até três níveis (departamento › categoria › subcategoria), editada pela gestão.
// O produto fica sempre numa categoria sem subcategorias, a partir do segundo nível.
import { ErroHttp } from '../middlewares/erros.ts';
import { existeProdutoNaCategoria } from '../repositories/equipamentosRepository.ts';
import {
  atualizarCategoria, buscarCategoria, existeSubcategoria, inserirCategoria, listarCategorias, type CategoriaGravada,
} from '../repositories/mercadologicoRepository.ts';

const NIVEL_MAXIMO = 3;

export interface CategoriaDaArvore extends CategoriaGravada {
  subcategorias: CategoriaDaArvore[];
}

function naoEncontrada(): ErroHttp {
  return new ErroHttp(404, 'CATEGORIA_NAO_ENCONTRADA', 'Categoria não encontrada.');
}

function duplicada(): ErroHttp {
  return new ErroHttp(409, 'CATEGORIA_DUPLICADA', 'Já existe uma categoria com este nome no mesmo nível.');
}

function invalida(motivo: string, campo: string): ErroHttp {
  return new ErroHttp(400, 'CATEGORIA_INVALIDA', motivo, { [campo]: motivo });
}

export async function consultarMercadologico(): Promise<CategoriaDaArvore[]> {
  const categorias = await listarCategorias();
  const filhas = (paiId: number | null): CategoriaDaArvore[] => categorias
    .filter((categoria) => categoria.paiId === paiId)
    .map((categoria) => ({ ...categoria, subcategorias: filhas(categoria.id) }));
  return filhas(null);
}

// Sem pai, nasce um departamento. Categoria com produtos não se subdivide: os produtos ficariam fora das folhas.
export async function criarCategoria(dados: { nome: string; paiId?: number }): Promise<CategoriaGravada> {
  let nivel = 1;
  if (dados.paiId !== undefined) {
    const pai = await buscarCategoria(dados.paiId);
    if (!pai) throw naoEncontrada();
    if (pai.nivel >= NIVEL_MAXIMO) throw invalida('O mercadológico vai até três níveis: subcategoria não se subdivide.', 'paiId');
    if (!pai.ativa) throw invalida('A categoria escolhida está inativa.', 'paiId');
    if (await existeProdutoNaCategoria(pai.id, false)) {
      throw new ErroHttp(409, 'CATEGORIA_EM_USO', 'Esta categoria tem produtos: mova-os para outra antes de criar subcategorias.');
    }
    nivel = pai.nivel + 1;
  }
  const categoria = await inserirCategoria({ paiId: dados.paiId ?? null, nivel, nome: dados.nome });
  if (!categoria) throw duplicada();
  return categoria;
}

// Desativar some com a categoria das escolhas; antes, as subcategorias e os produtos ativos dela saem.
export async function alterarCategoria(id: number, mudanca: { nome?: string; ativa?: boolean }): Promise<CategoriaGravada> {
  const atual = await buscarCategoria(id);
  if (!atual) throw naoEncontrada();
  if (mudanca.ativa === false && ((await existeSubcategoria(id, true)) || (await existeProdutoNaCategoria(id, true)))) {
    throw new ErroHttp(409, 'CATEGORIA_EM_USO', 'Desative antes as subcategorias e os produtos ativos desta categoria.');
  }
  if (mudanca.ativa === true && atual.paiId !== null && !(await buscarCategoria(atual.paiId))?.ativa) {
    throw invalida('Ative antes a categoria de cima.', 'ativa');
  }
  const categoria = await atualizarCategoria(id, mudanca);
  if (categoria === null) throw duplicada();
  if (!categoria) throw naoEncontrada();
  return categoria;
}

// O produto vai numa categoria ativa, do segundo nível em diante e sem subcategorias.
export async function conferirCategoriaDoProduto(categoriaId: number): Promise<void> {
  const categoria = await buscarCategoria(categoriaId);
  if (!categoria || !categoria.ativa) throw invalida('Escolha uma categoria ativa do mercadológico.', 'categoriaId');
  if (categoria.nivel === 1) throw invalida('Escolha uma categoria dentro do departamento.', 'categoriaId');
  if (await existeSubcategoria(categoriaId, false)) throw invalida('Esta categoria tem subcategorias: escolha uma delas.', 'categoriaId');
}

// O departamento (primeiro nível) de cada categoria, para agrupar os itens do orçamento.
export async function departamentosPorCategoria(): Promise<Map<number, string>> {
  const categorias = await listarCategorias();
  const porId = new Map(categorias.map((categoria) => [categoria.id, categoria]));
  const departamento = (categoria: CategoriaGravada): string => {
    const pai = categoria.paiId === null ? undefined : porId.get(categoria.paiId);
    return pai ? departamento(pai) : categoria.nome;
  };
  return new Map(categorias.map((categoria) => [categoria.id, departamento(categoria)]));
}
