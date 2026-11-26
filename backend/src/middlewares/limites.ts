// Limites de requisição por IP, contra abuso e força bruta.
import { rateLimit } from 'express-rate-limit';

interface OpcoesDoLimite {
  janelaMs: number;
  maximo: number;
}

// Conta as requisições por IP dentro da janela; a de número maximo + 1 recebe 429.
// A contagem vive na instância: cada rota cria o seu limite.
export function criarLimite({ janelaMs, maximo }: OpcoesDoLimite) {
  return rateLimit({
    windowMs: janelaMs,
    limit: maximo,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'MUITAS_REQUISICOES', message: 'Muitas requisições. Aguarde um pouco e tente de novo.' } },
  });
}
