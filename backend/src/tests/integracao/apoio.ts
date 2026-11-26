// Apoio aos testes no banco real: um município fictício com tudo o que a simulação lê, a equipe e o login.
import bcrypt from 'bcrypt';
import type { Express } from 'express';
import request, { type Response } from 'supertest';
import { db } from '../../database/conexao.ts';
import type { Papel } from '../../tipos/tabelas.ts';

export const CEP_DE_TESTE = '99999000';
export const SENHA_DE_TESTE = 'senha-de-teste-123';
const CODIGO_IBGE = 9999999;
const CNPJ = '00000000000191';
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// O CEP já fica no cache: a simulação não chama o ViaCEP. Pode rodar mais de uma vez.
export async function prepararMunicipioDeTeste(): Promise<void> {
  await db('municipio').insert({ codigo_ibge: CODIGO_IBGE, nome: 'Cidade de Teste', uf: 'SP' }).onConflict('codigo_ibge').ignore();
  await db('distribuidora').insert({ sigla: 'DISTRIBUIDORA TESTE', cnpj: CNPJ, nome: 'Distribuidora de Teste' }).onConflict('cnpj').ignore();
  const { id: distribuidoraId } = await db('distribuidora').where({ cnpj: CNPJ }).first('id');
  await db('municipio_distribuidora')
    .insert({ codigo_ibge: CODIGO_IBGE, distribuidora_id: distribuidoraId, conjuntos: 10, sugerida: true })
    .onConflict(['codigo_ibge', 'distribuidora_id']).ignore();
  await db('tarifa').insert({
    distribuidora_id: distribuidoraId, subgrupo: 'B1', modalidade: 'Convencional', classe: 'Residencial', subclasse: 'Residencial',
    te_rs_kwh: '0.300000', tusd_rs_kwh: '0.450000', fio_b_rs_kwh: '0.250000', inicio_vigencia: '2025-07-01',
  }).onConflict(['distribuidora_id', 'subgrupo', 'modalidade', 'classe', 'subclasse', 'inicio_vigencia']).ignore();
  const hspMensal = Object.fromEntries(MESES.map((mes) => [`hsp_${mes}`, '5.000']));
  await db('irradiacao_municipio').insert({ codigo_ibge: CODIGO_IBGE, hsp_anual: '5.000', ...hspMensal }).onConflict('codigo_ibge').ignore();
  // IPCA em 12 meses e Selic meta, em %.
  await db('indicador_economico').insert([
    { serie: 13522, data: '2026-10-01', valor: '4.500000' },
    { serie: 432, data: '2026-10-01', valor: '15.000000' },
  ]).onConflict(['serie', 'data']).ignore();
  await db('cep_cache').insert({ cep: CEP_DE_TESTE, codigo_ibge: CODIGO_IBGE }).onConflict('cep').ignore();
}

// Grava direto no banco, como o script que cria a conta da TI. Custo baixo no bcrypt só para o teste ser rápido.
export async function criarUsuarioDeTeste(papel: Papel, email: string): Promise<number> {
  const [{ id }] = await db('usuario')
    .insert({ nome: `Equipe ${papel}`, email, papel, senha_hash: await bcrypt.hash(SENHA_DE_TESTE, 4) })
    .returning('id');
  return id;
}

export function cookieDaSessao(resposta: Response): string {
  const cookies = ([] as string[]).concat(resposta.headers['set-cookie'] ?? []);
  const sessao = cookies.find((cookie) => cookie.startsWith('sessao='));
  if (!sessao) throw new Error('A resposta não trouxe o cookie da sessão.');
  return sessao.split(';')[0];
}

// Login de verdade, pela API.
export async function entrarComo(app: Express, email: string, senha = SENHA_DE_TESTE): Promise<string> {
  const resposta = await request(app).post('/api/auth/login').send({ email, senha });
  if (resposta.status !== 200) throw new Error(`Login de ${email} falhou com ${resposta.status}.`);
  return cookieDaSessao(resposta);
}

// Simulação pública no município de teste; devolve o código.
export async function simularNoMunicipioDeTeste(app: Express, consumoMedioKwh = 400): Promise<string> {
  const resposta = await request(app).post('/api/simulacoes').send({ cep: CEP_DE_TESTE, tipoLigacao: 'monofasico', consumoMedioKwh });
  if (resposta.status !== 201) throw new Error(`Simulação falhou com ${resposta.status}: ${JSON.stringify(resposta.body)}`);
  return resposta.body.simulacao.codigo;
}

export async function pedirPropostaDaSimulacao(app: Express, codigo: string, email: string): Promise<void> {
  const resposta = await request(app).post('/api/clientes')
    .send({ simulacao: codigo, nome: 'Cliente de Teste', email, telefone: '(19) 99999-0000', aceite: true });
  if (resposta.status !== 201) throw new Error(`Pedido de proposta falhou com ${resposta.status}: ${JSON.stringify(resposta.body)}`);
}
