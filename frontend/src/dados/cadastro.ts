import type { BaseDoItemDoKit, MaoDeObraNoOrcamento, TipoDeProduto } from '../services/api.ts';
import { formatarNumero, formatarReais } from '../utils/formatar.ts';

// Rótulos do cadastro de produtos e dos kits, usados nas telas da gestão, no orçamento e no detalhe da simulação.

export const NOMES_DO_TIPO_DE_PRODUTO: Record<TipoDeProduto, string> = {
  modulo: 'Módulo', inversor: 'Inversor', material: 'Material', servico: 'Serviço', mao_de_obra: 'Mão de obra',
};

// Como a mão de obra aparece no documento do cliente, escolhido na configuração comercial.
export const NOMES_DA_MAO_DE_OBRA: Record<MaoDeObraNoOrcamento, string> = { item: 'Como item', nos_itens: 'Embutida nos itens', no_total: 'Só no total' };

// Sugestões para o campo de unidade, que aceita qualquer texto.
export const UNIDADES_COMUNS = ['un', 'm', 'par', 'cx', 'rolo', 'kit', 'kWp'];

// Em minúscula, porque aparecem depois do fator: "2 × por módulo".
export const NOMES_DA_BASE: Record<BaseDoItemDoKit, string> = {
  dimensionamento: 'pelo dimensionamento',
  por_projeto: 'por projeto',
  por_modulo: 'por módulo',
  por_kwp: 'por kWp',
  por_inversor: 'por inversor',
};

// "12", "3,30": quantidades de produto fracionável podem ter casas decimais.
export const formatarQuantidade = (quantidade: number) => formatarNumero(quantidade, Number.isInteger(quantidade) ? 0 : 2);

// "12 un", "3,30 kWp". A unidade é texto livre e aparece como foi cadastrada.
export function descreverQuantidade(quantidade: number, unidade: string): string {
  return `${formatarQuantidade(quantidade)} ${unidade}`;
}

// "R$ 6,00/m"
export const precoPorUnidade = (preco: number, unidade: string) => `${formatarReais(preco)}/${unidade}`;
