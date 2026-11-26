import type { CategoriaDoMercadologico } from '../services/api.ts';

// Onde um produto pode ficar: categoria do segundo nível em diante, sem subcategorias.
export interface CategoriaDeProduto {
  id: number;
  // "Elétrica CC › Proteção CC › DPS CC"
  caminho: string;
  departamentoId: number;
  // Ativa ela e todos os níveis acima: só assim aceita produto novo.
  ativa: boolean;
}

function folhas(categoria: CategoriaDoMercadologico, acima: string[], departamentoId: number, ativaAcima: boolean): CategoriaDeProduto[] {
  const caminho = [...acima, categoria.nome];
  const ativa = ativaAcima && categoria.ativa;
  if (categoria.subcategorias.length > 0) return categoria.subcategorias.flatMap((filha) => folhas(filha, caminho, departamentoId, ativa));
  return categoria.nivel === 1 ? [] : [{ id: categoria.id, caminho: caminho.join(' › '), departamentoId, ativa }];
}

export function categoriasDeProduto(arvore: CategoriaDoMercadologico[]): CategoriaDeProduto[] {
  return arvore.flatMap((departamento) => folhas(departamento, [], departamento.id, true));
}
