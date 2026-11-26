import type { KitResumido } from '../../../services/api.ts';

// Kits ativos, o padrão primeiro: são os que podem dar origem à lista de um orçamento.
export function kitsDisponiveis(kits: KitResumido[]): KitResumido[] {
  return kits.filter((kit) => kit.ativo).sort((a, b) => Number(b.padrao) - Number(a.padrao) || a.nome.localeCompare(b.nome, 'pt-BR'));
}

export const nomeDoKit = (kit: KitResumido) => (kit.padrao ? `${kit.nome} (padrão)` : kit.nome);
