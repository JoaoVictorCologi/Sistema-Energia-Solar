// Lista das importações agendadas: as do núcleo e as dos módulos.
import { jobsDosModulos } from '../modulos/index.ts';
import { importarBandeiras, TIPO_BANDEIRAS_ANEEL } from '../services/bandeirasService.ts';
import { importarDistribuidorasDosMunicipios, TIPO_DISTRIBUIDORAS_ANEEL } from '../services/distribuidorasService.ts';
import { importarIndicadores, TIPO_INDICADORES_BCB } from '../services/indicadoresService.ts';
import { importarTarifasDaAneel, TIPO_TARIFAS_ANEEL } from '../services/tarifasAneelService.ts';
import type { JobDeImportacao } from './tipos.ts';

// Agendas em cron, no fuso de São Paulo. Jobs com a mesma agenda rodam na ordem desta lista.
const jobsDoNucleo: JobDeImportacao[] = [
  { tipo: TIPO_TARIFAS_ANEEL, descricao: 'Tarifas (TE, TUSD) e Fio B da ANEEL', agenda: '0 6 * * *', executar: importarTarifasDaAneel },
  { tipo: TIPO_INDICADORES_BCB, descricao: 'IPCA e Selic do Banco Central', agenda: '0 6 * * *', executar: importarIndicadores },
  // Semanal (domingo, 05:00): a área de cada distribuidora quase não muda.
  { tipo: TIPO_DISTRIBUIDORAS_ANEEL, descricao: 'Distribuidora de cada município (ANEEL)', agenda: '0 5 * * 0', executar: importarDistribuidorasDosMunicipios },
  // Diária, junto com as tarifas: roda depois dos indicadores.
  { tipo: TIPO_BANDEIRAS_ANEEL, descricao: 'Bandeira tarifária de cada mês (ANEEL)', agenda: '0 6 * * *', executar: importarBandeiras },
];

export function listarJobs(): JobDeImportacao[] {
  return [...jobsDoNucleo, ...jobsDosModulos];
}
