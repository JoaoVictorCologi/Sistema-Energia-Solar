// Consulta à ANEEL das bandeiras tarifárias: a bandeira acionada em cada mês e o adicional em R$/MWh.
// O recurso tem uma linha por mês desde 2015 (cerca de 150): uma página com só as colunas usadas.
import { z } from 'zod';
import { buscarRecursosDoPacote, percorrerDatastore, type RecursoDoCkan } from './ckan.ts';
import { ErroDeIntegracao } from './http.ts';

const CONJUNTO_DE_BANDEIRAS = 'bandeiras-tarifarias';
const RECURSO_DE_ACIONAMENTO = 'Bandeira Tarifária - Acionamento';

// Valor com vírgula decimal, em R$/MWh (",00" na verde); a conversão fica no service.
const esquemaAcionamento = z.object({
  DatCompetencia: z.string(),
  NomBandeiraAcionada: z.string(),
  VlrAdicionalBandeira: z.string(),
});

export type AcionamentoDaAneel = z.infer<typeof esquemaAcionamento>;

// Procura pelo nome, para não depender de um id fixo na fonte.
export async function buscarRecursoDeBandeiras(): Promise<RecursoDoCkan> {
  const recursos = await buscarRecursosDoPacote(CONJUNTO_DE_BANDEIRAS);
  const recurso = recursos.find((item) => item.nome === RECURSO_DE_ACIONAMENTO && item.datastoreAtivo);
  if (!recurso) throw new ErroDeIntegracao(`A ANEEL não tem mais o recurso ${RECURSO_DE_ACIONAMENTO} com DataStore ativo.`);
  return recurso;
}

export async function buscarAcionamentos(recursoId: string): Promise<AcionamentoDaAneel[]> {
  const acionamentos: AcionamentoDaAneel[] = [];
  await percorrerDatastore({
    recursoId, filtros: {}, campos: ['DatCompetencia', 'NomBandeiraAcionada', 'VlrAdicionalBandeira'], limiteDePaginas: 1,
  }, (registros) => {
    for (const registro of registros) {
      const resultado = esquemaAcionamento.safeParse(registro);
      if (!resultado.success) throw new ErroDeIntegracao('A ANEEL devolveu uma bandeira num formato inesperado (colunas mudaram?).');
      acionamentos.push(resultado.data);
    }
  });
  return acionamentos;
}
