import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarApp } from '../../app.ts';
import { db } from '../../database/conexao.ts';
import { criarUsuarioDeTeste, entrarComo, simularNoMunicipioDeTeste, prepararMunicipioDeTeste } from './apoio.ts';

// O mercadológico e o kit genérico vêm da migration; o cadastro e os kits passam pela API, com o SQL de verdade.
const app = criarApp();
let gestor = '';

const categoria = async (nome: string): Promise<number> => (await db('categoria_produto').where({ nome }).first('id')).id;
const produto = async (codigo: string): Promise<number> => (await db('equipamento').where({ codigo }).first('id')).id;
const kitPadrao = async (): Promise<string> => (await db('kit').where({ padrao: true }).first('nome')).nome;
const composicaoDa = async (codigo: string) => (await db('simulacao').where({ codigo }).first('resultado')).resultado.composicaoDoInvestimento;

beforeAll(async () => {
  await prepararMunicipioDeTeste();
  await criarUsuarioDeTeste('gestor', 'gestor.cadastro@teste.local');
  gestor = await entrarComo(app, 'gestor.cadastro@teste.local');
});

afterAll(() => db.destroy());

describe('cadastro e kits no banco real', () => {
  it('a migration deixa o mercadológico e o kit padrão genérico prontos para o simulador', async () => {
    const { categorias } = (await request(app).get('/api/admin/mercadologico').set('Cookie', gestor)).body;
    const { kits } = (await request(app).get('/api/admin/kits').set('Cookie', gestor)).body;
    const padrao = (await request(app).get(`/api/admin/kits/${kits[0].id}`).set('Cookie', gestor)).body.kit;

    expect(categorias).toHaveLength(9);
    expect(padrao).toMatchObject({ nome: 'Kit padrão genérico', padrao: true, completo: true });
    expect(padrao.itens.filter(({ base }: { base: string }) => base === 'dimensionamento')).toHaveLength(15);
  });

  it('a simulação usa o kit padrão genérico', async () => {
    const codigo = await simularNoMunicipioDeTeste(app);

    const composicao = await composicaoDa(codigo);
    expect(composicao.kit).toBe('Kit padrão genérico');
    expect(composicao.itens.map(({ nome }: { nome: string }) => nome)).toContain('Projeto e homologação (genérico)');
    expect(composicao.investimento).toBeCloseTo(composicao.subtotal * 1.2, 1);
  });

  it('cadastra material com especificações e múltiplo de venda, e recusa código repetido', async () => {
    const corpo = {
      tipo: 'material', categoriaId: await categoria('Cerâmica'), codigo: 'GANCHO-CER', nome: 'Gancho para telha cerâmica', unidade: 'un',
      multiploDeVenda: 10, especificacoes: [{ nome: 'Material', valor: 'Aço inox' }], preco: 12.5,
    };

    const criado = await request(app).post('/api/admin/equipamentos').set('Cookie', gestor).send(corpo);
    const repetido = await request(app).post('/api/admin/equipamentos').set('Cookie', gestor).send({ ...corpo, nome: 'Outro gancho' });
    const lista = await request(app).get('/api/admin/equipamentos').query({ categoriaId: corpo.categoriaId }).set('Cookie', gestor);

    expect(criado.status).toBe(201);
    expect(criado.body.equipamento).toMatchObject({ especificacoes: [{ nome: 'Material', valor: 'Aço inox' }], multiploDeVenda: 10, potenciaW: null });
    expect(repetido.body.error.code).toBe('EQUIPAMENTO_DUPLICADO');
    expect(lista.body.equipamentos.map(({ codigo }: { codigo: string }) => codigo)).toEqual(['GANCHO-CER']);
  });

  it('categoria com produto não se subdivide nem é desativada', async () => {
    const ceramica = await categoria('Cerâmica');

    expect((await request(app).post('/api/admin/mercadologico').set('Cookie', gestor).send({ nome: 'Colonial', paiId: ceramica })).status).toBe(400);
    const kits = await categoria('Kits de estrutura');
    expect((await request(app).post('/api/admin/mercadologico').set('Cookie', gestor).send({ nome: 'Kit 4 módulos', paiId: kits })).body.error.code).toBe('CATEGORIA_EM_USO');
    expect((await request(app).patch(`/api/admin/mercadologico/${kits}`).set('Cookie', gestor).send({ ativa: false })).body.error.code).toBe('CATEGORIA_EM_USO');
  });

  it('um kit novo vira padrão no lugar do genérico, e a simulação passa a usá-lo', async () => {
    const novo = (await request(app).post('/api/admin/kits').set('Cookie', gestor).send({ nome: 'Kit cerâmico' })).body.kit;
    for (const item of [{ equipamentoId: await produto('GEN-MOD-550') }, { equipamentoId: await produto('GEN-INV-3') },
      { equipamentoId: await produto('GANCHO-CER'), base: 'por_modulo', fator: 4 }]) {
      expect((await request(app).post(`/api/admin/kits/${novo.id}/itens`).set('Cookie', gestor).send(item)).status).toBe(201);
    }

    const padrao = await request(app).patch(`/api/admin/kits/${novo.id}`).set('Cookie', gestor).send({ padrao: true });
    const codigo = await simularNoMunicipioDeTeste(app);

    expect(padrao.body.kit).toMatchObject({ padrao: true, completo: true });
    expect(await kitPadrao()).toBe('Kit cerâmico');
    const ganchos = (await composicaoDa(codigo)).itens.find(({ nome }: { nome: string }) => nome === 'Gancho para telha cerâmica');
    // 4 ganchos por módulo, vendidos em múltiplos de 10.
    expect(ganchos.quantidade % 10).toBe(0);
  });

  it('o único módulo do kit padrão não é desativado; o genérico volta a ser o padrão', async () => {
    const desativar = await request(app).patch(`/api/admin/equipamentos/${await produto('GEN-MOD-550')}`).set('Cookie', gestor).send({ ativo: false });
    const generico = (await db('kit').where({ nome: 'Kit padrão genérico' }).first('id')).id;

    expect(desativar.body.error.code).toBe('KIT_PADRAO_INCOMPLETO');
    expect((await request(app).patch(`/api/admin/kits/${generico}`).set('Cookie', gestor).send({ padrao: true })).status).toBe(200);
    expect(await kitPadrao()).toBe('Kit padrão genérico');
  });
});
