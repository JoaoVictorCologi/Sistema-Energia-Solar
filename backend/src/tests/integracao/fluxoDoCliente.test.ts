import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarApp } from '../../app.ts';
import { db } from '../../database/conexao.ts';
import { CEP_DE_TESTE, criarUsuarioDeTeste, entrarComo, pedirPropostaDaSimulacao, prepararMunicipioDeTeste, simularNoMunicipioDeTeste } from './apoio.ts';

// Do visitante à exclusão dos dados, pela API e no banco de verdade. Cada passo usa o que o anterior criou.
const app = criarApp();
const EMAIL_DO_TITULAR = 'titular.fluxo@teste.local';
let gestor = '';
let operador = '';
let codigo = '';
let codigoDeOutroCliente = '';
let clienteId = 0;
let propostaId = 0;
let segundaVersaoId = 0;

beforeAll(async () => {
  await prepararMunicipioDeTeste();
  await criarUsuarioDeTeste('gestor', 'gestor.fluxo@teste.local');
  await criarUsuarioDeTeste('operador', 'operador.fluxo@teste.local');
  gestor = await entrarComo(app, 'gestor.fluxo@teste.local');
  operador = await entrarComo(app, 'operador.fluxo@teste.local');
});

afterAll(() => db.destroy());

describe('do pedido do visitante à exclusão dos dados', () => {
  it('o visitante simula e recebe só o resumo; o resultado completo fica gravado', async () => {
    const resposta = await request(app).post('/api/simulacoes')
      .send({ cep: CEP_DE_TESTE, tipoLigacao: 'monofasico', consumoMedioKwh: 400, perfilDeConsumo: 'noite' });

    expect(resposta.status).toBe(201);
    codigo = resposta.body.simulacao.codigo;
    expect(resposta.body.simulacao.dimensionamento.numeroModulos).toBeGreaterThan(0);
    expect(resposta.body.simulacao.fioB.valorPublicado).toBe(true);
    expect(resposta.body.simulacao).not.toHaveProperty('premissas');
    const gravada = await db('simulacao').where({ codigo }).first('cliente_id', 'resultado');
    expect(gravada.cliente_id).toBeNull();
    expect(gravada.resultado.premissas).toBeDefined();
  });

  it('o pedido de proposta cria o cliente com o aceite e liga a simulação a ele', async () => {
    await pedirPropostaDaSimulacao(app, codigo, EMAIL_DO_TITULAR);
    codigoDeOutroCliente = await simularNoMunicipioDeTeste(app);
    await pedirPropostaDaSimulacao(app, codigoDeOutroCliente, 'outro.fluxo@teste.local');

    const busca = await request(app).get('/api/admin/clientes').query({ busca: EMAIL_DO_TITULAR }).set('Cookie', operador);

    expect(busca.body.total).toBe(1);
    clienteId = busca.body.clientes[0].id;
    expect((await db('cliente').where({ id: clienteId }).first('aceite_em')).aceite_em).toBeInstanceOf(Date);
    expect((await db('simulacao').where({ codigo }).first('cliente_id')).cliente_id).toBe(clienteId);
  });

  it('a equipe vê a simulação completa, com o cliente', async () => {
    const resposta = await request(app).get(`/api/admin/simulacoes/${codigo}`).set('Cookie', operador);

    expect(resposta.status).toBe(200);
    expect(resposta.body.simulacao.cliente.id).toBe(clienteId);
    expect(resposta.body.simulacao.premissas).toBeDefined();
  });

  it('o orçamento vai do rascunho ao aceite', async () => {
    const categoria = async (nome: string) => (await db('categoria_produto').where({ nome }).first('id')).id;
    const modulo = await request(app).post('/api/admin/equipamentos').set('Cookie', gestor)
      .send({ tipo: 'modulo', categoriaId: await categoria('Módulos fotovoltaicos'), fabricante: 'Teste', modelo: 'Módulo 550 W', potenciaW: 550, degradacaoAnual: 0.005, preco: 700 });
    const inversor = await request(app).post('/api/admin/equipamentos').set('Cookie', gestor)
      .send({ tipo: 'inversor', categoriaId: await categoria('Inversores'), fabricante: 'Teste', modelo: 'Inversor 3 kW', potenciaW: 3000, preco: 3500 });
    const { formas } = (await request(app).get('/api/admin/formas-pagamento').set('Cookie', operador)).body;
    const avista = formas.find((forma: { tipo: string }) => forma.tipo === 'avista');

    // Nasce do kit padrão; o operador troca o módulo e o inversor pelos cadastrados.
    const rascunho = await request(app).post('/api/admin/propostas').set('Cookie', operador).send({ simulacao: codigo });
    const itemDo = (tipo: string) => rascunho.body.proposta.itens.find((item: { tipo: string }) => item.tipo === tipo).id;
    for (const [tipo, equipamentoId] of [['modulo', modulo.body.equipamento.id], ['inversor', inversor.body.equipamento.id]]) {
      const troca = await request(app).patch(`/api/admin/propostas/${rascunho.body.proposta.id}/itens/${itemDo(tipo)}`).set('Cookie', operador).send({ equipamentoId });
      expect(troca.status).toBe(200);
    }
    expect(await db('proposta_item').where({ proposta_id: rascunho.body.proposta.id, equipamento_id: modulo.body.equipamento.id }).first('origem')).toEqual({ origem: 'manual' });
    expect(rascunho.status).toBe(201);
    expect(rascunho.body.proposta.status).toBe('rascunho');
    propostaId = rascunho.body.proposta.id;
    const condicao = await request(app).post(`/api/admin/propostas/${propostaId}/condicoes`).set('Cookie', operador).send({ formaPagamentoId: avista.id });
    expect(condicao.status).toBe(201);
    const enviada = await request(app).post(`/api/admin/propostas/${propostaId}/enviar`).set('Cookie', operador);
    expect(enviada.body.proposta.status).toBe('enviada');

    const aceita = await request(app).patch(`/api/admin/propostas/${propostaId}/status`).set('Cookie', operador).send({ status: 'aceita' });

    expect(aceita.status).toBe(200);
    expect((await db('proposta').where({ id: propostaId }).first('status')).status).toBe('aceita');
  });

  it('uma nova versão do orçamento aceito fica ligada à primeira', async () => {
    const versao2 = await request(app).post(`/api/admin/propostas/${propostaId}/nova-versao`).set('Cookie', operador).send({});

    expect(versao2.status).toBe(201);
    segundaVersaoId = versao2.body.proposta.id;
    expect(await db('proposta').where({ id: segundaVersaoId }).first('versao', 'proposta_raiz_id')).toEqual({ versao: 2, proposta_raiz_id: propostaId });
  });

  it('o titular recebe os dados e depois eles são excluídos de vez', async () => {
    const exportacao = await request(app).get(`/api/admin/clientes/${clienteId}/dados`).set('Cookie', gestor);
    expect(exportacao.status).toBe(200);
    expect(exportacao.body.cliente.email).toBe(EMAIL_DO_TITULAR);
    expect(exportacao.body.propostas.map(({ versao }: { versao: number }) => versao)).toEqual([1, 2]);
    expect(exportacao.text).not.toContain('margem');

    const exclusao = await request(app).delete(`/api/admin/clientes/${clienteId}`).set('Cookie', gestor);

    expect(exclusao.status).toBe(204);
    expect(await db('cliente').where({ id: clienteId }).first('id')).toBeUndefined();
    expect(await db('simulacao').where({ codigo }).first('id')).toBeUndefined();
    // As duas versões saem juntas, mesmo com a segunda apontando para a primeira.
    expect(await db('proposta').whereIn('id', [propostaId, segundaVersaoId]).first('id')).toBeUndefined();
    for (const tabela of ['proposta_item', 'proposta_ajuste', 'proposta_condicao', 'proposta_evento']) {
      expect(await db(tabela).whereIn('proposta_id', [propostaId, segundaVersaoId]).first('id')).toBeUndefined();
    }
  });

  it('os dados dos outros clientes continuam', async () => {
    const outro = await db('simulacao').where({ codigo: codigoDeOutroCliente }).first('cliente_id');

    expect(outro.cliente_id).not.toBeNull();
    expect(await db('cliente').where({ id: outro.cliente_id }).first('id')).toBeDefined();
  });
});
