// Testes no banco real: PostgreSQL de verdade, num banco só para eles. Cada execução recria todas as tabelas.
// Uso: npm run test:integracao, com DATABASE_URL_TESTE no .env.
import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

if (existsSync('.env')) process.loadEnvFile('.env');
const urlDoBanco = process.env.DATABASE_URL_TESTE;
if (!urlDoBanco) {
  throw new Error('Defina DATABASE_URL_TESTE no .env com um banco só para testes, ex.: postgres://usuario:senha@localhost:5432/solar_gestao_teste');
}
// Trava contra apontar para o banco de trabalho por engano: os testes apagam e recriam tudo.
if (!new URL(urlDoBanco).pathname.endsWith('_teste')) {
  throw new Error('DATABASE_URL_TESTE precisa apontar para um banco cujo nome termina em _teste.');
}

const ambiente = { NODE_ENV: 'test', DATABASE_URL: urlDoBanco, JWT_SECRET: 'segredo-de-teste-com-mais-de-32-caracteres' };
// A preparação do banco roda neste processo, antes dos testes: ela também precisa ver o banco de teste.
Object.assign(process.env, ambiente);

export default defineConfig({
  test: {
    include: ['src/tests/integracao/**/*.test.ts'],
    globalSetup: ['src/tests/integracao/prepararBanco.ts'],
    // Um arquivo por vez: todos usam o mesmo banco.
    fileParallelism: false,
    // O bcrypt e o cálculo de 25 anos levam alguns segundos por teste.
    testTimeout: 30_000,
    env: ambiente,
  },
});
