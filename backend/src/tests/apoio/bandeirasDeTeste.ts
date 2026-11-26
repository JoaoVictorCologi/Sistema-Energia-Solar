// Histórico de bandeiras para os testes: termina sempre no mês pedido, para não envelhecer com o calendário.
import { Decimal } from 'decimal.js';
import type { BandeiraDoMes } from '../../repositories/bandeirasRepository.ts';
import type { NomeDaBandeira } from '../../tipos/tabelas.ts';
import { somarMeses } from '../../utils/datas.ts';

// Adicional de cada bandeira desde 04/2024, em R$/kWh sem impostos.
export const ADICIONAL: Record<NomeDaBandeira, string> = {
  verde: '0', amarela: '0.01885', vermelha_p1: '0.04463', vermelha_p2: '0.07877', escassez_hidrica: '0.142',
};

// Do mais recente para o mais antigo: nomes[0] é o mês pedido.
export function bandeirasAte(ateMes: string, nomes: NomeDaBandeira[]): BandeiraDoMes[] {
  return nomes.map((nome, recuo) => ({ mes: somarMeses(ateMes, -recuo), nome, adicional: new Decimal(ADICIONAL[nome]) }));
}

// O padrão dos testes: 12 meses de bandeira verde, que não mudam o cálculo.
export async function mesesVerdes(ateMes: string, quantidade: number): Promise<BandeiraDoMes[]> {
  return bandeirasAte(ateMes, Array.from({ length: quantidade }, () => 'verde' as const));
}
