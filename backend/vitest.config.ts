import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // Os testes no banco real rodam à parte, com npm run test:integracao.
    exclude: [...configDefaults.exclude, 'src/tests/integracao/**'],
    // Ambiente dos testes de unidade: nenhum abre conexão com este banco, porque os repositories são simulados.
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgres://teste:teste@localhost:5432/solar_gestao_teste',
      JWT_SECRET: 'segredo-de-teste-com-mais-de-32-caracteres',
    },
  },
});
