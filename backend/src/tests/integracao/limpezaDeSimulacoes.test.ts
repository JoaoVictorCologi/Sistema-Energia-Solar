import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarApp } from '../../app.ts';
import { db } from '../../database/conexao.ts';
import { criarUsuarioDeTeste, entrarComo, pedirPropostaDaSimulacao, prepararMunicipioDeTeste, simularNoMunicipioDeTeste } from './apoio.ts';

const app = criarApp();
const DIA_MS = 24 * 60 * 60_000;
let gestor = '';

// A simulação nasce agora; aqui ela passa a ter sido criada há alguns dias.
async function envelhecer(codigo: string, dias: number): Promise<void> {
  await db('simulacao').where({ codigo }).update({ criado_em: new Date(Date.now() - dias * DIA_MS) });
}

beforeAll(async () => {
  await prepararMunicipioDeTeste();
  await criarUsuarioDeTeste('gestor', 'gestor.limpeza@teste.local');
  await criarUsuarioDeTeste('operador', 'operador.limpeza@teste.local');
  gestor = await entrarComo(app, 'gestor.limpeza@teste.local');
});

afterAll(() => db.destroy());

describe('limpeza das simulações sem pedido', () => {
  it('exclui só as sem pedido mais antigas que o prazo, e a prévia bate com o que sai', async () => {
    const antigaSemPedido = await simularNoMunicipioDeTeste(app);
    const antigaComPedido = await simularNoMunicipioDeTeste(app);
    const recenteSemPedido = await simularNoMunicipioDeTeste(app);
    await pedirPropostaDaSimulacao(app, antigaComPedido, 'cliente.limpeza@teste.local');
    await envelhecer(antigaSemPedido, 40);
    await envelhecer(antigaComPedido, 40);

    const previa = await request(app).get('/api/admin/simulacoes/limpeza').query({ diasSemPedido: 30 }).set('Cookie', gestor);
    const limpeza = await request(app).post('/api/admin/simulacoes/limpeza').set('Cookie', gestor).send({ diasSemPedido: 30 });

    expect(previa.body.quantidade).toBeGreaterThanOrEqual(1);
    expect(limpeza.status).toBe(200);
    expect(limpeza.body.excluidas).toBe(previa.body.quantidade);
    const restantes = await db('simulacao').whereIn('codigo', [antigaSemPedido, antigaComPedido, recenteSemPedido]).pluck('codigo');
    expect(restantes.sort()).toEqual([antigaComPedido, recenteSemPedido].sort());
  });

  it('o operador não limpa', async () => {
    const operador = await entrarComo(app, 'operador.limpeza@teste.local');

    const resposta = await request(app).post('/api/admin/simulacoes/limpeza').set('Cookie', operador).send({ diasSemPedido: 30 });

    expect(resposta.status).toBe(403);
  });
});
