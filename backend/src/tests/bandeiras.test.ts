import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Decimal } from 'decimal.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AcionamentoDaAneel } from '../integracoes/bandeirasAneel.ts';
import { ErroDeImportacao } from '../jobs/tipos.ts';
import { gravarBandeiras, listarBandeirasGravadas } from '../repositories/bandeirasRepository.ts';
import { adicionalDoMes, converterAcionamento, importarBandeiras, mediaDoAdicional } from '../services/bandeirasService.ts';
import { bandeirasAte } from './apoio/bandeirasDeTeste.ts';

vi.mock('../repositories/bandeirasRepository.ts', () => ({ listarBandeirasGravadas: vi.fn(), gravarBandeiras: vi.fn(), listarUltimasBandeiras: vi.fn() }));

const PASTA_DAS_FIXTURES = path.join(import.meta.dirname, 'fixtures', 'aneel');
const lerFixture = (nome: string) => JSON.parse(readFileSync(path.join(PASTA_DAS_FIXTURES, nome), 'utf8'));
const ACIONAMENTOS: AcionamentoDaAneel[] = lerFixture('datastore_search-bandeiras.json').result.records;
const CONTEXTO = { importacaoId: 9, agora: new Date('2026-11-23T09:00:00Z') };

function respostaJson(corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

// Responde como a ANEEL, a partir das fixtures; `registros` troca as linhas do DataStore.
function simularAneel(registros: AcionamentoDaAneel[] = ACIONAMENTOS) {
  const fetch = vi.fn(async (url: string, _opcoes?: RequestInit) => (url.includes('package_show')
    ? respostaJson(lerFixture('package_show-bandeiras.json'))
    : respostaJson({ success: true, result: { records: registros } })));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const acionamento = (DatCompetencia: string, NomBandeiraAcionada: string, VlrAdicionalBandeira: string) => ({ DatCompetencia, NomBandeiraAcionada, VlrAdicionalBandeira });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarBandeirasGravadas).mockResolvedValue([]);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('conversão das bandeiras da ANEEL', () => {
  it('converte o adicional de R$/MWh para R$/kWh e o nome para o código do sistema', () => {
    expect(converterAcionamento(acionamento('2025-10-01', 'Vermelha P1', '44,63'))).toEqual({ mes: '2025-10', nome: 'vermelha_p1', adicional: new Decimal('0.04463') });
    expect(converterAcionamento(acionamento('2026-11-01', 'Verde', ',00'))).toEqual({ mes: '2026-11', nome: 'verde', adicional: new Decimal(0) });
    expect(converterAcionamento(acionamento('2021-09-01', 'Escassez Hídrica', '142,00')).adicional.toString()).toBe('0.142');
    expect(converterAcionamento(acionamento('2024-06-01', 'Vermelha P2', '78,77')).nome).toBe('vermelha_p2');
  });

  it.each([
    ['nome desconhecido', acionamento('2026-11-01', 'Vermelha P3', '90,00')],
    ['nome que só existe no JavaScript', acionamento('2026-11-01', 'constructor', '10,00')],
    ['verde com adicional', acionamento('2026-11-01', 'Verde', '18,85')],
    ['amarela sem adicional', acionamento('2026-11-01', 'Amarela', ',00')],
    ['adicional em outra unidade', acionamento('2026-11-01', 'Amarela', '18850,00')],
    ['competência fora do primeiro dia', acionamento('2026-11-15', 'Verde', ',00')],
  ])('%s recusa a importação', (_caso, linha) => {
    expect(() => converterAcionamento(linha)).toThrow(ErroDeImportacao);
  });
});

describe('importação das bandeiras', () => {
  it('lê só as colunas usadas do recurso de acionamento e grava todos os meses na primeira vez', async () => {
    const fetch = simularAneel();

    const resultado = await importarBandeiras(CONTEXTO);

    const consulta = JSON.parse(fetch.mock.calls.find(([url]) => url.endsWith('datastore_search'))?.[1]?.body as string);
    expect(consulta).toMatchObject({ resource_id: '0591b8f6-fe54-437b-b72b-1aa2efd46e42', fields: ['DatCompetencia', 'NomBandeiraAcionada', 'VlrAdicionalBandeira'] });
    expect(resultado).toEqual({ status: 'sucesso', linhasGravadas: 15, versaoDaFonte: '2026-11-23T08:05:53.171015' });
    const [gravadas, importacaoId] = vi.mocked(gravarBandeiras).mock.calls[0];
    expect(gravadas).toHaveLength(15);
    expect(importacaoId).toBe(9);
  });

  it('sem mês novo nem revisto, não grava nada', async () => {
    simularAneel();
    vi.mocked(listarBandeirasGravadas).mockResolvedValue(ACIONAMENTOS.map(converterAcionamento));

    const resultado = await importarBandeiras(CONTEXTO);

    expect(resultado).toMatchObject({ status: 'sem_alteracao', linhasGravadas: 0 });
    expect(vi.mocked(gravarBandeiras).mock.calls[0][0]).toEqual([]);
  });

  it('grava só o mês novo e o mês que a ANEEL revisou', async () => {
    simularAneel();
    const jaGravadas = ACIONAMENTOS.slice(0, -1).map(converterAcionamento);
    const revista = jaGravadas.findIndex(({ mes }) => mes === '2026-09');
    jaGravadas[revista] = { ...jaGravadas[revista], nome: 'verde', adicional: new Decimal(0) };
    vi.mocked(listarBandeirasGravadas).mockResolvedValue(jaGravadas);

    const resultado = await importarBandeiras(CONTEXTO);

    expect(resultado.linhasGravadas).toBe(2);
    expect(vi.mocked(gravarBandeiras).mock.calls[0][0].map(({ mes, nome }) => `${mes} ${nome}`)).toEqual(['2026-09 amarela', '2026-11 verde']);
  });

  it.each([
    ['uma linha inválida', [...ACIONAMENTOS, acionamento('2026-12-01', 'Roxa', '10,00')], /Roxa/],
    ['o mesmo mês duas vezes', [...ACIONAMENTOS, ACIONAMENTOS[3]], /mais de uma vez/],
    ['nenhum mês', [], /nenhum mês/],
  ])('%s recusa a importação inteira, sem gravar', async (_caso, registros, mensagem) => {
    simularAneel(registros);

    await expect(importarBandeiras(CONTEXTO)).rejects.toThrow(mensagem);
    expect(gravarBandeiras).not.toHaveBeenCalled();
  });
});

describe('histórico usado na simulação', () => {
  const ANO_COM_AMARELA = bandeirasAte('2026-11', ['verde', 'verde', 'amarela', 'amarela', 'amarela', 'amarela', 'amarela', 'verde', 'verde', 'verde', 'verde', 'amarela']);

  it('a média é a soma dos adicionais dividida pelos meses, com 6 casas', () => {
    expect(mediaDoAdicional(ANO_COM_AMARELA).toString()).toBe('0.009425');
    expect(mediaDoAdicional(bandeirasAte('2026-11', ['vermelha_p1', 'amarela', 'verde'])).toString()).toBe('0.02116');
  });

  it('sem histórico, a média é zero, como na bandeira verde', () => {
    expect(mediaDoAdicional([]).isZero()).toBe(true);
  });

  it('o adicional de um mês é o daquele mês; mês desconhecido ou não informado usa a média', () => {
    const historico = { meses: ANO_COM_AMARELA, adicionalMedio: mediaDoAdicional(ANO_COM_AMARELA) };

    expect(adicionalDoMes(historico, '2026-08').toString()).toBe('0.01885');
    expect(adicionalDoMes(historico, '2026-11').toString()).toBe('0');
    expect(adicionalDoMes(historico, '2024-01').toString()).toBe('0.009425');
    expect(adicionalDoMes(historico, undefined).toString()).toBe('0.009425');
  });
});
