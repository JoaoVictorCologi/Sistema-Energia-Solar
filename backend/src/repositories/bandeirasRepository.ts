// Bandeiras tarifárias por mês, importadas da ANEEL.
import { Decimal } from 'decimal.js';
import { db } from '../database/conexao.ts';
import type { BandeiraTarifaria, NomeDaBandeira } from '../tipos/tabelas.ts';

export interface BandeiraDoMes {
  // 'AAAA-MM'
  mes: string;
  nome: NomeDaBandeira;
  // Reais por kWh, sem impostos.
  adicional: Decimal;
}

const comoBandeira = (linha: Pick<BandeiraTarifaria, 'competencia' | 'nome' | 'adicional_rs_kwh'>): BandeiraDoMes => ({
  mes: linha.competencia.slice(0, 7), nome: linha.nome, adicional: new Decimal(linha.adicional_rs_kwh),
});

// As mais recentes até o mês informado, da mais nova para a mais antiga.
export async function listarUltimasBandeiras(ateMes: string, quantidade: number): Promise<BandeiraDoMes[]> {
  const linhas = await db<BandeiraTarifaria>('bandeira_tarifaria')
    .select('competencia', 'nome', 'adicional_rs_kwh')
    .where('competencia', '<=', `${ateMes}-01`)
    .orderBy('competencia', 'desc')
    .limit(quantidade);
  return linhas.map(comoBandeira);
}

export async function listarBandeirasGravadas(): Promise<BandeiraDoMes[]> {
  const linhas = await db<BandeiraTarifaria>('bandeira_tarifaria').select('competencia', 'nome', 'adicional_rs_kwh');
  return linhas.map(comoBandeira);
}

// Mês novo entra; mês já gravado com outra bandeira ou valor é atualizado. Um só comando: tudo ou nada.
export async function gravarBandeiras(bandeiras: BandeiraDoMes[], importacaoId: number, agora: Date): Promise<void> {
  if (bandeiras.length === 0) return;
  const linhas = bandeiras.map(({ mes, nome, adicional }) => ({
    competencia: `${mes}-01`, nome, adicional_rs_kwh: adicional.toString(), importacao_id: importacaoId, atualizado_em: agora,
  }));
  await db<BandeiraTarifaria>('bandeira_tarifaria').insert(linhas).onConflict('competencia').merge(['nome', 'adicional_rs_kwh', 'importacao_id', 'atualizado_em']);
}
