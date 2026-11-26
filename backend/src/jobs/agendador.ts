// Agendador das importações: agrupa os jobs por agenda e dispara cada grupo no fuso de São Paulo.
import cron, { type ScheduledTask } from 'node-cron';
import { buscarUltimasTentativas, registrarImportacao } from '../services/importacoesService.ts';
import { listarJobs } from './index.ts';
import type { JobDeImportacao } from './tipos.ts';

export interface JobAgendado {
  job: JobDeImportacao;
  // Tempo entre duas execuções seguidas da agenda do job.
  intervaloMs: number;
}

function mensagemDe(erro: unknown): unknown {
  return erro instanceof Error ? erro.message : erro;
}

// Jobs com a mesma agenda rodam um depois do outro, na ordem da lista (ANEEL antes do Banco Central).
// A falha de um não impede os seguintes.
async function executarEmSequencia(jobs: JobDeImportacao[]): Promise<void> {
  for (const job of jobs) {
    try {
      const importacao = await registrarImportacao(job);
      if (importacao.status === 'erro') console.error(`Importação ${job.tipo} falhou: ${importacao.mensagem}`);
    } catch (erro) {
      console.error(`Importação ${job.tipo} não rodou: ${mensagemDe(erro)}`);
    }
  }
}

// Um dia na agenda diária, uma semana na semanal.
export function intervaloDaAgenda(tarefa: Pick<ScheduledTask, 'getNextRuns'>): number {
  const [proxima, seguinte] = tarefa.getNextRuns(2);
  return seguinte.getTime() - proxima.getTime();
}

// Servidor desligado ou dormindo (hospedagem gratuita sem acesso) perde o horário da agenda. Ao ligar, roda o job
// cuja última tentativa, com qualquer resultado, ficou mais antiga que o intervalo da agenda: uma falha não se
// repete a cada vez que o servidor liga. Job que nunca rodou fica de fora: a primeira carga é manual, na ordem
// da instalação (as tarifas dependem das distribuidoras).
export async function recuperarImportacoesAtrasadas(agendados: JobAgendado[], agora = new Date()): Promise<void> {
  let ultimas: Map<string, Date>;
  try {
    ultimas = await buscarUltimasTentativas();
  } catch (erro) {
    console.error(`Importações atrasadas não conferidas: ${mensagemDe(erro)}`);
    return;
  }
  const atrasados = agendados.filter(({ job, intervaloMs }) => {
    const ultima = ultimas.get(job.tipo);
    return ultima !== undefined && agora.getTime() - ultima.getTime() >= intervaloMs;
  });
  await executarEmSequencia(atrasados.map(({ job }) => job));
}

export function iniciarAgendador(): void {
  const jobs = listarJobs();
  const agendados: JobAgendado[] = [];
  for (const agenda of new Set(jobs.map((job) => job.agenda))) {
    const doGrupo = jobs.filter((job) => job.agenda === agenda);
    // noOverlap: uma execução longa não se sobrepõe à seguinte.
    const tarefa = cron.schedule(agenda, () => executarEmSequencia(doGrupo), { timezone: 'America/Sao_Paulo', noOverlap: true });
    const intervaloMs = intervaloDaAgenda(tarefa);
    agendados.push(...doGrupo.map((job) => ({ job, intervaloMs })));
  }
  void recuperarImportacoesAtrasadas(agendados);
}
