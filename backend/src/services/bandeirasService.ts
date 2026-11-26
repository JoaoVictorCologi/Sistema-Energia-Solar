// Bandeira tarifária: a importação da ANEEL e o histórico que a simulação usa.
import { Decimal } from 'decimal.js';
import { buscarAcionamentos, buscarRecursoDeBandeiras, type AcionamentoDaAneel } from '../integracoes/bandeirasAneel.ts';
import { ErroDeImportacao, type ContextoDaImportacao, type ResultadoDaImportacao } from '../jobs/tipos.ts';
import { gravarBandeiras, listarBandeirasGravadas, listarUltimasBandeiras, type BandeiraDoMes } from '../repositories/bandeirasRepository.ts';
import type { NomeDaBandeira } from '../tipos/tabelas.ts';
import { converterValorDaAneel } from './tarifasAneelService.ts';

export const TIPO_BANDEIRAS_ANEEL = 'aneel-bandeiras';

// As cinco bandeiras em vigor desde 2015; outro nome recusa a importação.
const NOMES_DA_ANEEL = new Map<string, NomeDaBandeira>([
  ['Verde', 'verde'], ['Amarela', 'amarela'], ['Vermelha P1', 'vermelha_p1'], ['Vermelha P2', 'vermelha_p2'], ['Escassez Hídrica', 'escassez_hidrica'],
]);

// Acima disso é erro de unidade: o maior adicional já cobrado foi o da escassez hídrica, R$ 142 por MWh.
const ADICIONAL_MAXIMO_RS_KWH = new Decimal('0.3');

// A média cobre um ano inteiro, com meses de seca e de chuva.
const MESES_DA_MEDIA = 12;

export interface HistoricoDeBandeiras {
  // Até 12 meses, do mais recente ao mais antigo, terminando no mês atual ou antes.
  meses: BandeiraDoMes[];
  // Média do adicional nesses meses, em R$/kWh sem impostos. Sem histórico, zero, como na bandeira verde.
  adicionalMedio: Decimal;
}

export function converterAcionamento({ DatCompetencia, NomBandeiraAcionada, VlrAdicionalBandeira }: AcionamentoDaAneel): BandeiraDoMes {
  if (!/^\d{4}-\d{2}-01$/.test(DatCompetencia)) throw new ErroDeImportacao(`Competência inválida na bandeira: "${DatCompetencia}"`);
  const mes = DatCompetencia.slice(0, 7);
  const nome = NOMES_DA_ANEEL.get(NomBandeiraAcionada);
  if (!nome) throw new ErroDeImportacao(`Bandeira desconhecida em ${mes}: "${NomBandeiraAcionada}"`);
  const adicional = converterValorDaAneel(VlrAdicionalBandeira);
  // A verde não tem adicional; as outras sempre têm.
  const valorEsperado = nome === 'verde' ? adicional.isZero() : adicional.gt(0) && adicional.lte(ADICIONAL_MAXIMO_RS_KWH);
  if (!valorEsperado) throw new ErroDeImportacao(`Adicional fora do esperado em ${mes}: ${VlrAdicionalBandeira} R$/MWh na bandeira ${NomBandeiraAcionada}`);
  return { mes, nome, adicional };
}

// Só o que mudou: mês novo, ou mês que a ANEEL revisou.
export function separarMudancas(daAneel: BandeiraDoMes[], gravadas: BandeiraDoMes[]): BandeiraDoMes[] {
  const gravadaDoMes = new Map(gravadas.map((bandeira) => [bandeira.mes, bandeira]));
  return daAneel.filter((bandeira) => {
    const gravada = gravadaDoMes.get(bandeira.mes);
    return !gravada || gravada.nome !== bandeira.nome || !gravada.adicional.eq(bandeira.adicional);
  });
}

// Diária, porque a ANEEL anuncia a bandeira do mês seguinte na última semana do mês. O histórico inteiro cabe numa
// página, e qualquer linha fora do esperado recusa a importação sem gravar nada.
export async function importarBandeiras({ importacaoId, agora }: ContextoDaImportacao): Promise<ResultadoDaImportacao> {
  const recurso = await buscarRecursoDeBandeiras();
  const bandeiras = (await buscarAcionamentos(recurso.id)).map(converterAcionamento);
  if (bandeiras.length === 0) throw new ErroDeImportacao('A ANEEL não devolveu nenhum mês de bandeira.');
  if (new Set(bandeiras.map(({ mes }) => mes)).size !== bandeiras.length) throw new ErroDeImportacao('A ANEEL devolveu o mesmo mês de bandeira mais de uma vez.');
  const mudancas = separarMudancas(bandeiras, await listarBandeirasGravadas());
  await gravarBandeiras(mudancas, importacaoId, agora);
  return { status: mudancas.length > 0 ? 'sucesso' : 'sem_alteracao', linhasGravadas: mudancas.length, versaoDaFonte: recurso.modificadoEm };
}

export function mediaDoAdicional(meses: BandeiraDoMes[]): Decimal {
  if (meses.length === 0) return new Decimal(0);
  return Decimal.sum(...meses.map(({ adicional }) => adicional)).div(meses.length).toDecimalPlaces(6);
}

// A bandeira muda todo mês, com a chuva e o custo da geração. A média dos últimos 12 meses vale para todo o período
// simulado, em vez de repetir por 25 anos a bandeira de um mês só.
export async function buscarHistoricoDeBandeiras(mesAtual: string): Promise<HistoricoDeBandeiras> {
  const meses = await listarUltimasBandeiras(mesAtual, MESES_DA_MEDIA);
  return { meses, adicionalMedio: mediaDoAdicional(meses) };
}

// A conta de luz já traz a bandeira do mês dela. Sem saber o mês, ou sem a bandeira dele, vale a média.
export function adicionalDoMes(historico: HistoricoDeBandeiras, mes: string | undefined): Decimal {
  return historico.meses.find((bandeira) => bandeira.mes === mes)?.adicional ?? historico.adicionalMedio;
}
