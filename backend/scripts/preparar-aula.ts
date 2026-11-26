// Prepara o banco para demonstração em aula: cria o administrador (se ainda não existir) e cadastra produtos,
// kits realistas (preços de mercado no Brasil) e formas de pagamento, SEM criar clientes nem simulações.
//
// Uso interativo (pede nome, e-mail e senha oculta no terminal):
//   npm run preparar-aula
//
// Uso não interativo (ex.: deploy/SSH na AWS, sem expor senha no histórico de argumentos):
//   ADMIN_NOME="Equipe Solar" ADMIN_EMAIL="admin@solargestao.local" ADMIN_SENHA="..." npm run preparar-aula
//
// Só catálogo e kits (quando o admin já existe):
//   npm run preparar-aula -- --sem-admin
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { z } from 'zod';
import { ErroDeConfiguracao, obterEnv } from '../src/config/env.ts';

const esquemaAdministrador = z.object({
  nome: z.string().trim().min(2, 'informe o nome').max(120, 'nome longo demais'),
  email: z.email('e-mail inválido').max(254, 'e-mail longo demais'),
  senha: z.string().min(10, 'a senha precisa ter pelo menos 10 caracteres').max(72, 'a senha pode ter no máximo 72 caracteres'),
});

try {
  obterEnv();
} catch (erro) {
  if (!(erro instanceof ErroDeConfiguracao)) throw erro;
  console.error(erro.message);
  process.exit(1);
}

const { db } = await import('../src/database/conexao.ts');
const { garantirAdministrador, prepararCatalogoDeAula } = await import('../src/services/catalogoAulaService.ts');

const pularAdmin = process.argv.includes('--sem-admin');

async function lerAdminNoTerminal() {
  let saidaMuda = false;
  const saida = new Writable({
    write(trecho, _codificacao, terminar) {
      if (!saidaMuda) process.stdout.write(trecho);
      terminar();
    },
  });
  const terminal = createInterface({ input: process.stdin, output: saida, terminal: process.stdin.isTTY });
  const linhas = terminal[Symbol.asyncIterator]();
  const perguntar = async (pergunta: string, oculta = false) => {
    process.stdout.write(pergunta);
    saidaMuda = oculta;
    const { value } = await linhas.next();
    saidaMuda = false;
    if (oculta) process.stdout.write('\n');
    return value ?? '';
  };

  try {
    const nome = await perguntar('Nome do administrador: ');
    const email = await perguntar('E-mail do administrador: ');
    const senha = await perguntar('Senha (mínimo 10 caracteres): ', true);
    const confirmacao = await perguntar('Repita a senha: ', true);
    if (senha !== confirmacao) throw new Error('As senhas não conferem.');
    return validarAdmin({ nome, email: email.trim(), senha });
  } finally {
    terminal.close();
  }
}

function validarAdmin(entrada: { nome: string; email: string; senha: string }) {
  const resultado = esquemaAdministrador.safeParse(entrada);
  if (!resultado.success) throw new Error(resultado.error.issues.map((problema) => problema.message).join('; '));
  return resultado.data;
}

async function obterDadosDoAdmin() {
  const { ADMIN_NOME, ADMIN_EMAIL, ADMIN_SENHA } = process.env;
  if (ADMIN_NOME || ADMIN_EMAIL || ADMIN_SENHA) {
    if (!ADMIN_NOME || !ADMIN_EMAIL || !ADMIN_SENHA) {
      throw new Error('Para modo não interativo, informe ADMIN_NOME, ADMIN_EMAIL e ADMIN_SENHA juntos.');
    }
    return validarAdmin({ nome: ADMIN_NOME, email: ADMIN_EMAIL.trim(), senha: ADMIN_SENHA });
  }
  return lerAdminNoTerminal();
}

try {
  let adminId: number | null = null;
  if (!pularAdmin) {
    const admin = await garantirAdministrador(await obterDadosDoAdmin());
    adminId = admin.id;
    console.log(admin.criado ? `Administrador criado: ${admin.email}` : `Administrador já existia: ${admin.email} (mantido).`);
  }

  const resumo = await prepararCatalogoDeAula(adminId);
  console.log(
    `Catálogo de aula pronto: ${resumo.produtosCriados} produto(s) criado(s), ${resumo.produtosAtualizados} atualizado(s), `
    + `${resumo.kitsCriados} kit(s) criado(s), ${resumo.formasAtivadas} forma(s) de pagamento ativada(s).`,
  );
  console.log(`Kit padrão ativo: ${resumo.kitPadrao}`);
  console.log('Nenhum cliente, simulação ou orçamento foi criado ou alterado.');
} catch (erro) {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
