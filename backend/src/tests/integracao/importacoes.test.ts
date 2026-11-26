import { afterAll, describe, expect, it } from 'vitest';
import { db } from '../../database/conexao.ts';
import { recuperarImportacoesAtrasadas, type JobAgendado } from '../../jobs/agendador.ts';
import { listarJobs } from '../../jobs/index.ts';
import { ErroDeImportacao, type JobDeImportacao } from '../../jobs/tipos.ts';
import { iniciarImportacao } from '../../repositories/importacoesRepository.ts';
import { buscarUltimasTentativas, listarSituacaoDasImportacoes, registrarImportacao } from '../../services/importacoesService.ts';

const DIA_MS = 24 * 60 * 60_000;

// O job de verdade com a execução trocada: nada sai para a internet.
function comExecucao(tipo: string, executar: JobDeImportacao['executar']): JobDeImportacao {
  const job = listarJobs().find((item) => item.tipo === tipo);
  if (!job) throw new Error(`Job ${tipo} não existe.`);
  return { ...job, executar };
}

const semAlteracao: JobDeImportacao['executar'] = async () => ({ status: 'sem_alteracao', linhasGravadas: 0 });

afterAll(() => db.destroy());

describe('registro das importações', () => {
  it('a tela mostra a última execução e o último sucesso, mesmo depois de uma falha', async () => {
    await registrarImportacao(comExecucao('bcb-indicadores', async () => ({ status: 'sucesso', linhasGravadas: 3, versaoDaFonte: 'v1' })));
    const falha = await registrarImportacao(comExecucao('bcb-indicadores', async () => {
      throw new ErroDeImportacao('Fonte fora do ar.');
    }));

    const situacao = (await listarSituacaoDasImportacoes()).find((item) => item.tipo === 'bcb-indicadores');

    expect(falha.status).toBe('erro');
    expect(situacao?.ultimaExecucao).toMatchObject({ status: 'erro', mensagem: 'Fonte fora do ar.' });
    expect(situacao?.ultimoSucessoEm).toBeInstanceOf(Date);
    expect(situacao?.desatualizada).toBe(false);
  });

  it('uma execução em andamento trava a próxima; uma esquecida, de um servidor reiniciado, não', async () => {
    await iniciarImportacao('aneel-tarifas', new Date(Date.now() - 60 * 60_000));
    await expect(registrarImportacao(comExecucao('aneel-tarifas', semAlteracao))).resolves.toMatchObject({ status: 'sem_alteracao' });

    await iniciarImportacao('aneel-tarifas', new Date());
    await expect(registrarImportacao(comExecucao('aneel-tarifas', semAlteracao))).rejects.toMatchObject({ status: 409, codigo: 'IMPORTACAO_EM_ANDAMENTO' });
  });
});

describe('importações atrasadas ao ligar o servidor', () => {
  it('roda só o job cuja última tentativa passou do intervalo da agenda', async () => {
    await registrarImportacao(comExecucao('aneel-distribuidoras', semAlteracao), new Date(Date.now() - 8 * DIA_MS));
    const executados: string[] = [];
    const agendado = (tipo: string, intervaloMs: number): JobAgendado => ({
      job: comExecucao(tipo, async () => {
        executados.push(tipo);
        return { status: 'sem_alteracao', linhasGravadas: 0 };
      }),
      intervaloMs,
    });

    await recuperarImportacoesAtrasadas([agendado('bcb-indicadores', DIA_MS), agendado('aneel-distribuidoras', 7 * DIA_MS)]);

    expect(executados).toEqual(['aneel-distribuidoras']);
    const ultimaTentativa = (await buscarUltimasTentativas()).get('aneel-distribuidoras');
    expect(Date.now() - (ultimaTentativa?.getTime() ?? 0)).toBeLessThan(60_000);
  });
});
