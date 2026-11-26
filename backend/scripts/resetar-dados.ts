// Volta os dados de usuário aos valores iniciais, mantendo os dados de raiz. Para quando uma mudança grande
// deixaria os dados antigos incoerentes. Uso: npm run resetar-dados -- --confirmar
import { ErroDeConfiguracao, obterEnv } from '../src/config/env.ts';

if (!process.argv.includes('--confirmar')) {
  console.error('Apaga clientes, simulações, orçamentos, cadastro de produtos, kits, configuração comercial e usuários. Rode com --confirmar.');
  process.exit(1);
}

try {
  obterEnv();
} catch (erro) {
  if (!(erro instanceof ErroDeConfiguracao)) throw erro;
  console.error(erro.message);
  process.exit(1);
}

const { db } = await import('../src/database/conexao.ts');
const { resetarDadosDeUsuario } = await import('../src/repositories/dadosIniciaisRepository.ts');

try {
  await resetarDadosDeUsuario();
  console.log('Dados de usuário zerados e valores iniciais gravados. Crie o primeiro acesso com npm run criar-admin.');
} catch (erro) {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
