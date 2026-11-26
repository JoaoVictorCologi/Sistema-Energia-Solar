import { readFileSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { criarApp } from '../../app.ts';
import { db } from '../../database/conexao.ts';
import { listarJobs } from '../../jobs/index.ts';
import { listarUltimasBandeiras } from '../../repositories/bandeirasRepository.ts';
import { registrarImportacao } from '../../services/importacoesService.ts';
import { CEP_DE_TESTE, prepararMunicipioDeTeste } from './apoio.ts';

// A ANEEL responde com as fixtures (respostas reais reduzidas): nada sai para a internet.
const PASTA_DAS_FIXTURES = path.join(import.meta.dirname, '..', 'fixtures', 'aneel');
const lerFixture = (nome: string) => readFileSync(path.join(PASTA_DAS_FIXTURES, nome), 'utf8');

function simularAneel(): void {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(
    lerFixture(url.includes('package_show') ? 'package_show-bandeiras.json' : 'datastore_search-bandeiras.json'),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  )));
}

const jobDeBandeiras = () => listarJobs().find(({ tipo }) => tipo === 'aneel-bandeiras')!;

beforeAll(async () => {
  await prepararMunicipioDeTeste();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(() => db.destroy());

describe('bandeiras no banco real', () => {
  it('a importação grava cada mês uma vez; a seguinte, sem novidade, não grava nada', async () => {
    simularAneel();

    const primeira = await registrarImportacao(jobDeBandeiras());
    const segunda = await registrarImportacao(jobDeBandeiras());

    expect(primeira).toMatchObject({ status: 'sucesso', linhas_gravadas: 15 });
    expect(segunda).toMatchObject({ status: 'sem_alteracao', linhas_gravadas: 0 });
    expect(await db('bandeira_tarifaria').count({ total: '*' }).first()).toEqual({ total: '15' });
  });

  it('lê os 12 meses mais recentes até o mês pedido, do mais novo para o mais antigo', async () => {
    const meses = await listarUltimasBandeiras('2026-10', 12);

    expect(meses).toHaveLength(12);
    expect(meses[0]).toMatchObject({ mes: '2026-10', nome: 'verde' });
    expect(meses[1].adicional.toString()).toBe('0.01885');
    expect(meses.at(-1)?.mes).toBe('2025-11');
  });

  it('a simulação usa a média e mostra a bandeira ao visitante', async () => {
    const resposta = await request(criarApp()).post('/api/simulacoes').send({ cep: CEP_DE_TESTE, tipoLigacao: 'monofasico', consumoMedioKwh: 400 });

    expect(resposta.status).toBe(201);
    expect(resposta.body.simulacao.bandeira.maisRecente).toEqual({ mes: '2026-11', nome: 'verde' });
    expect(resposta.body.simulacao.bandeira.ultimosMeses).toHaveLength(12);
    const { resultado } = await db('simulacao').where({ codigo: resposta.body.simulacao.codigo }).first('resultado');
    expect(resultado.premissas.tarifaSemImpostos.adicionalBandeira).toBeGreaterThan(0);
  });
});
