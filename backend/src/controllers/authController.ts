// Login, logout, usuário da sessão atual e troca da própria senha.
import type { CookieOptions, Request, Response } from 'express';
import { z } from 'zod';
import { obterEnv } from '../config/env.ts';
import { NOME_DO_COOKIE, usuarioDaSessao } from '../middlewares/autenticar.ts';
import { ErroHttp } from '../middlewares/erros.ts';
import {
  autenticarUsuario,
  DURACAO_DA_SESSAO_MS,
  gerarToken,
  trocarPropriaSenha,
} from '../services/authService.ts';

export const esquemaLogin = z.object({
  email: z.email().max(254),
  senha: z.string().min(1).max(200),
});

// O bcrypt só considera os primeiros 72 bytes da senha.
export const esquemaTrocaDeSenha = z.object({
  senhaAtual: z.string().min(1, 'Informe a senha atual.').max(200),
  novaSenha: z.string().min(10, 'A senha precisa ter pelo menos 10 caracteres.').max(72, 'A senha pode ter no máximo 72 caracteres.'),
}).refine(({ senhaAtual, novaSenha }) => senhaAtual !== novaSenha, { message: 'A nova senha precisa ser diferente da atual.', path: ['novaSenha'] });

// HttpOnly: o JavaScript da página não lê o token. Lax: outro site não envia o cookie num POST.
function opcoesDoCookie(): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', secure: obterEnv().NODE_ENV === 'production', path: '/' };
}

function gravarSessao(resposta: Response, token: string): void {
  resposta.cookie(NOME_DO_COOKIE, token, { ...opcoesDoCookie(), maxAge: DURACAO_DA_SESSAO_MS });
}

export async function entrar(requisicao: Request, resposta: Response): Promise<void> {
  const { email, senha } = requisicao.body as z.infer<typeof esquemaLogin>;
  const usuario = await autenticarUsuario(email, senha);

  gravarSessao(resposta, gerarToken(usuario));
  resposta.json({ usuario });
}

// As outras sessões caem com a troca; esta continua com um token emitido agora.
export async function trocarSenha(requisicao: Request, resposta: Response): Promise<void> {
  const sessao = usuarioDaSessao(resposta);
  const { senhaAtual, novaSenha } = requisicao.body as z.infer<typeof esquemaTrocaDeSenha>;
  await trocarPropriaSenha(sessao.id, senhaAtual, novaSenha);

  gravarSessao(resposta, gerarToken(sessao));
  resposta.status(204).end();
}

export function sair(_requisicao: Request, resposta: Response): void {
  resposta.clearCookie(NOME_DO_COOKIE, opcoesDoCookie());
  resposta.status(204).end();
}

// O autenticar já leu o usuário no banco nesta requisição.
export function obterUsuarioLogado(_requisicao: Request, resposta: Response): void {
  const { usuario } = resposta.locals;
  if (!usuario) throw new ErroHttp(401, 'NAO_AUTENTICADO', 'Faça login para continuar.');

  resposta.json({ usuario });
}
