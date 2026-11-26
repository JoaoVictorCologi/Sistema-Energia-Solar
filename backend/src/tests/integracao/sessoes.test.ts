import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { criarApp } from '../../app.ts';
import { db } from '../../database/conexao.ts';
import { cookieDaSessao, criarUsuarioDeTeste, entrarComo, SENHA_DE_TESTE } from './apoio.ts';

// A data de corte das sessões vai e volta do banco de verdade, em milissegundos. O relógio do teste fica parado e
// só anda quando o teste manda, para cada passo ter um instante conhecido.
const EMAIL_DO_GESTOR = 'gestor.sessoes@teste.local';
const EMAIL_DO_OPERADOR = 'operador.sessoes@teste.local';
const NOVA_SENHA = 'outra-senha-de-teste-456';
let instante = Date.now();
let gestorId = 0;
let operadorId = 0;

// Por padrão, avança 5 s; o teste do mesmo segundo pede passos menores.
function avancarRelogio(milissegundos = 5_000): void {
  instante += milissegundos;
  vi.setSystemTime(instante);
}

function quemSou(cookie: string) {
  return request(criarApp()).get('/api/auth/me').set('Cookie', cookie);
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  // Começa no início de um segundo, para o teste do mesmo segundo caber dentro dele.
  instante = Math.floor(instante / 1000) * 1000;
  vi.setSystemTime(instante);
  gestorId = await criarUsuarioDeTeste('gestor', EMAIL_DO_GESTOR);
  operadorId = await criarUsuarioDeTeste('operador', EMAIL_DO_OPERADOR);
});

afterAll(async () => {
  vi.useRealTimers();
  await db.destroy();
});

describe('trocar a própria senha', () => {
  it('encerra as outras sessões e mantém a de quem trocou', async () => {
    const app = criarApp();
    const nesteAparelho = await entrarComo(app, EMAIL_DO_GESTOR);
    const emOutroAparelho = await entrarComo(app, EMAIL_DO_GESTOR);
    avancarRelogio();

    const troca = await request(app).post('/api/auth/senha').set('Cookie', nesteAparelho).send({ senhaAtual: SENHA_DE_TESTE, novaSenha: NOVA_SENHA });

    expect(troca.status).toBe(204);
    expect((await quemSou(emOutroAparelho)).body.error.code).toBe('SESSAO_INVALIDA');
    expect((await quemSou(nesteAparelho)).status).toBe(401);
    const eu = await quemSou(cookieDaSessao(troca));
    expect(eu.status).toBe(200);
    expect(eu.body.usuario).toEqual({ id: gestorId, nome: 'Equipe gestor', email: EMAIL_DO_GESTOR, papel: 'gestor' });
  });

  it('a senha antiga deixa de entrar; a nova entra', async () => {
    const app = criarApp();

    expect((await request(app).post('/api/auth/login').send({ email: EMAIL_DO_GESTOR, senha: SENHA_DE_TESTE })).status).toBe(401);
    await expect(entrarComo(app, EMAIL_DO_GESTOR, NOVA_SENHA)).resolves.toMatch(/^sessao=/);
  });
});

describe('redefinir a senha pela gestão', () => {
  it('encerra as sessões do usuário, que entra com a senha nova', async () => {
    const app = criarApp();
    const gestor = await entrarComo(app, EMAIL_DO_GESTOR, NOVA_SENHA);
    const operador = await entrarComo(app, EMAIL_DO_OPERADOR);
    avancarRelogio();

    const redefinicao = await request(app).post(`/api/admin/usuarios/${operadorId}/senha`).set('Cookie', gestor).send({ senha: 'senha-redefinida-789' });

    expect(redefinicao.status).toBe(204);
    expect((await quemSou(operador)).status).toBe(401);
    await expect(entrarComo(app, EMAIL_DO_OPERADOR, 'senha-redefinida-789')).resolves.toMatch(/^sessao=/);
  });
});

describe('papel', () => {
  it('o gestor não muda o próprio papel, e o banco continua igual', async () => {
    const gestor = await entrarComo(criarApp(), EMAIL_DO_GESTOR, NOVA_SENHA);

    const resposta = await request(criarApp()).patch(`/api/admin/usuarios/${gestorId}`).set('Cookie', gestor).send({ papel: 'operador' });

    expect(resposta.status).toBe(409);
    expect((await db('usuario').where({ id: gestorId }).first('papel')).papel).toBe('gestor');
  });
});

describe('sessões no mesmo segundo', () => {
  it('uma sessão aberta no mesmo segundo, antes da troca, também cai; a de quem trocou continua', async () => {
    const app = criarApp();
    // O relógio está no início de um segundo: as três etapas acontecem dentro dele.
    avancarRelogio(1_000);
    const outroAparelho = await entrarComo(app, EMAIL_DO_GESTOR, NOVA_SENHA);
    avancarRelogio(300);
    const nesteAparelho = await entrarComo(app, EMAIL_DO_GESTOR, NOVA_SENHA);
    avancarRelogio(300);

    const troca = await request(app).post('/api/auth/senha').set('Cookie', nesteAparelho)
      .send({ senhaAtual: NOVA_SENHA, novaSenha: 'terceira-senha-de-teste-789' });

    expect(troca.status).toBe(204);
    expect((await quemSou(outroAparelho)).status).toBe(401);
    expect((await quemSou(cookieDaSessao(troca))).status).toBe(200);
  });
});
