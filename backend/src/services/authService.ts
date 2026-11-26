// Login, token de sessão e hash de senha.
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { obterEnv } from '../config/env.ts';
import { ErroHttp } from '../middlewares/erros.ts';
import {
  atualizarSenha,
  buscarSenhaDoUsuario,
  buscarUsuarioDaSessao,
  buscarUsuarioParaLogin,
  existeUsuarioComEmail,
  inserirUsuario,
  type UsuarioPublico,
} from '../repositories/usuariosRepository.ts';
import type { Papel } from '../tipos/tabelas.ts';

// O que o token guarda: só o necessário para autorizar, sem dados pessoais.
export interface UsuarioDaSessao {
  id: number;
  papel: Papel;
}

export const DURACAO_DA_SESSAO_MS = 8 * 60 * 60 * 1000;
const CUSTO_DO_BCRYPT = 12;
// Hash de uma senha aleatória já descartada: ver autenticarUsuario.
const HASH_DESCARTAVEL = '$2b$12$sSkHxSnHY7R8oKFzzi5QYOU9.ryJWRuKpu3rn0/cZr8GuAQewqXNO';

const esquemaDoToken = z.object({
  sub: z.string().regex(/^\d+$/),
  papel: z.enum(['admin', 'gestor', 'operador']),
  // Instante da emissão, em milissegundos: decide se a sessão é anterior a uma troca de senha. O iat do JWT,
  // em segundos, deixaria valer uma sessão aberta no mesmo segundo da troca.
  emitidoEmMs: z.number().int(),
});

function sessaoInvalida(): ErroHttp {
  return new ErroHttp(401, 'SESSAO_INVALIDA', 'Sessão expirada ou inválida. Faça login de novo.');
}

export async function autenticarUsuario(email: string, senha: string): Promise<UsuarioPublico> {
  const usuario = await buscarUsuarioParaLogin(email.toLowerCase());
  // Compara mesmo quando o e-mail não existe, para o tempo de resposta não revelar quais e-mails estão cadastrados.
  const senhaConfere = await bcrypt.compare(senha, usuario?.senha_hash ?? HASH_DESCARTAVEL);
  if (!usuario || !senhaConfere) {
    throw new ErroHttp(401, 'CREDENCIAIS_INVALIDAS', 'E-mail ou senha incorretos.');
  }
  return { id: usuario.id, nome: usuario.nome, email: usuario.email, papel: usuario.papel };
}

export function gerarToken(usuario: UsuarioDaSessao): string {
  return jwt.sign({ papel: usuario.papel, emitidoEmMs: Date.now() }, obterEnv().JWT_SECRET, {
    subject: String(usuario.id),
    expiresIn: DURACAO_DA_SESSAO_MS / 1000,
  });
}

export function lerToken(token: string): UsuarioDaSessao & { emitidoEm: number } {
  try {
    const conteudo = esquemaDoToken.parse(jwt.verify(token, obterEnv().JWT_SECRET, { algorithms: ['HS256'] }));
    return { id: Number(conteudo.sub), papel: conteudo.papel, emitidoEm: conteudo.emitidoEmMs };
  } catch {
    throw sessaoInvalida();
  }
}

// O token pode ser de um usuário excluído, com outro papel ou de antes de uma troca de senha: vale sempre o que
// está no banco, para a mudança ter efeito na hora, mesmo com a sessão aberta.
export async function lerSessao(token: string): Promise<UsuarioPublico> {
  const { id, emitidoEm } = lerToken(token);
  const usuario = await buscarUsuarioDaSessao(id);
  if (!usuario) throw sessaoInvalida();
  if (usuario.sessoes_validas_desde && emitidoEm < usuario.sessoes_validas_desde.getTime()) throw sessaoInvalida();
  return { id: usuario.id, nome: usuario.nome, email: usuario.email, papel: usuario.papel };
}

// Pede a senha atual, para uma sessão esquecida aberta não bastar para tomar a conta. As sessões abertas caem;
// quem trocou recebe um token novo no controller.
export async function trocarPropriaSenha(id: number, senhaAtual: string, novaSenha: string): Promise<void> {
  const senhaHash = await buscarSenhaDoUsuario(id);
  if (!senhaHash) throw sessaoInvalida();
  if (!(await bcrypt.compare(senhaAtual, senhaHash))) {
    throw new ErroHttp(400, 'SENHA_ATUAL_INCORRETA', 'A senha atual não confere.', { senhaAtual: 'Senha atual incorreta.' });
  }
  await gravarSenhaEEncerrarSessoes(id, novaSenha);
}

// O corte é marcado depois do hash, que leva centenas de milissegundos: uma sessão aberta com a senha antiga
// enquanto ele roda também cai.
export async function gravarSenhaEEncerrarSessoes(id: number, senha: string): Promise<void> {
  const senhaHash = await gerarHashDaSenha(senha);
  await atualizarSenha(id, senhaHash, new Date());
}

export async function criarAdministrador(dados: { nome: string; email: string; senha: string }): Promise<UsuarioPublico> {
  const email = dados.email.toLowerCase();
  if (await existeUsuarioComEmail(email)) {
    throw new Error(`Já existe um usuário com o e-mail ${email}.`);
  }
  const senha_hash = await gerarHashDaSenha(dados.senha);
  return inserirUsuario({ nome: dados.nome, email, senha_hash, papel: 'admin' });
}

export function gerarHashDaSenha(senha: string): Promise<string> {
  return bcrypt.hash(senha, CUSTO_DO_BCRYPT);
}
