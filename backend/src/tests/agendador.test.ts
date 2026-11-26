import cron from 'node-cron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { intervaloDaAgenda, recuperarImportacoesAtrasadas, type JobAgendado } from '../jobs/agendador.ts';
import type { JobDeImportacao } from '../jobs/tipos.ts';
import { buscarUltimasTentativas, registrarImportacao } from '../services/importacoesService.ts';

vi.mock('../services/importacoesService.ts', () => ({
  buscarUltimasTentativas: vi.fn(),
  registrarImportacao: vi.fn(),
}));

const DIA = 24 * 60 * 60_000;
const AGORA = new Date('2026-11-22T12:00:00Z');

function agendado(tipo: string, intervaloMs = DIA): JobAgendado {
  const job: JobDeImportacao = { tipo, descricao: tipo, agenda: '0 6 * * *', executar: vi.fn() };
  return { job, intervaloMs };
}

function tiposExecutados(): string[] {
  return vi.mocked(registrarImportacao).mock.calls.map(([job]) => job.tipo);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(registrarImportacao).mockImplementation(async (job) => ({
    id: 1, tipo: job.tipo, status: 'sucesso', iniciada_em: AGORA, finalizada_em: AGORA, versao_da_fonte: null, linhas_gravadas: 0, mensagem: null,
  }));
});

describe('intervalo da agenda', () => {
  it.each([['0 6 * * *', DIA], ['0 5 * * 0', 7 * DIA]])('%s → %d ms', (agenda, esperado) => {
    const tarefa = cron.createTask(agenda, () => undefined, { timezone: 'America/Sao_Paulo' });

    expect(intervaloDaAgenda(tarefa)).toBe(esperado);
    tarefa.destroy();
  });
});

describe('importações atrasadas ao ligar o servidor', () => {
  it('roda, na ordem da lista, só os jobs cuja última tentativa passou do intervalo', async () => {
    vi.mocked(buscarUltimasTentativas).mockResolvedValue(new Map([
      ['tarifas', new Date(AGORA.getTime() - DIA - 60_000)],
      ['indicadores', new Date(AGORA.getTime() - DIA + 60_000)],
      ['distribuidoras', new Date(AGORA.getTime() - 3 * DIA)],
    ]));

    await recuperarImportacoesAtrasadas([agendado('tarifas'), agendado('indicadores'), agendado('distribuidoras', 7 * DIA)], AGORA);

    expect(tiposExecutados()).toEqual(['tarifas']);
  });

  it('uma tentativa recente que falhou não se repete a cada vez que o servidor liga', async () => {
    vi.mocked(buscarUltimasTentativas).mockResolvedValue(new Map([['tarifas', new Date(AGORA.getTime() - 60 * 60_000)]]));

    await recuperarImportacoesAtrasadas([agendado('tarifas')], AGORA);

    expect(registrarImportacao).not.toHaveBeenCalled();
  });

  it('job que nunca rodou espera a carga manual da instalação', async () => {
    vi.mocked(buscarUltimasTentativas).mockResolvedValue(new Map());

    await recuperarImportacoesAtrasadas([agendado('tarifas'), agendado('distribuidoras', 7 * DIA)], AGORA);

    expect(registrarImportacao).not.toHaveBeenCalled();
  });

  it('a falha de um job não impede os seguintes', async () => {
    const antiga = new Date(AGORA.getTime() - 2 * DIA);
    vi.mocked(buscarUltimasTentativas).mockResolvedValue(new Map([['tarifas', antiga], ['indicadores', antiga]]));
    vi.mocked(registrarImportacao).mockRejectedValueOnce(new Error('Esta importação já está rodando.'));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await recuperarImportacoesAtrasadas([agendado('tarifas'), agendado('indicadores')], AGORA);

    expect(tiposExecutados()).toEqual(['tarifas', 'indicadores']);
    expect(consoleError).toHaveBeenCalledWith('Importação tarifas não rodou: Esta importação já está rodando.');
    consoleError.mockRestore();
  });

  it('banco fora do ar ao ligar: registra no log e não derruba o servidor', async () => {
    vi.mocked(buscarUltimasTentativas).mockRejectedValue(new Error('conexão recusada'));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(recuperarImportacoesAtrasadas([agendado('tarifas')], AGORA)).resolves.toBeUndefined();

    expect(consoleError).toHaveBeenCalledWith('Importações atrasadas não conferidas: conexão recusada');
    expect(registrarImportacao).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
