import { useCallback, useState } from 'react';
import { ErroDaApi } from '../services/api.ts';

// Estado de uma ação de botão ou formulário da área restrita: indica o andamento e guarda o erro da API.
// `executar` devolve undefined em caso de falha; a tela exibe `erro` no campo correspondente, quando a API o indica.
export function useAcao() {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<ErroDaApi | null>(null);

  const executar = useCallback(async <Resultado,>(acao: () => Promise<Resultado>): Promise<Resultado | undefined> => {
    setOcupado(true);
    setErro(null);
    try {
      return await acao();
    } catch (falha) {
      setErro(falha instanceof ErroDaApi ? falha : new ErroDaApi(0, 'ERRO_INTERNO', 'Algo deu errado. Tente de novo.'));
      return undefined;
    } finally {
      setOcupado(false);
    }
  }, []);

  return { executar, ocupado, erro, setErro };
}

// Mensagem para o aviso geral: a da API, quando ela não aponta campo, ou a dos campos que a tela não mostra junto do próprio campo.
// `exibidos` lista os campos mostrados na tela; um nome vale também para os filhos ('telhado' cobre 'telhado.areaM2').
// Assim nenhum erro some: um campo que a tela não tem, como `itens` (produto inativo no orçamento), vai para o aviso.
export function mensagemGeral(erro: ErroDaApi | null, exibidos: readonly string[] = []): string | null {
  if (!erro) return null;
  const campos = Object.entries(erro.campos);
  if (campos.length === 0) return erro.message;
  const soltos = campos.filter(([chave]) => !exibidos.some((campo) => chave === campo || chave.startsWith(`${campo}.`)));
  return soltos.length === 0 ? null : [...new Set(soltos.map(([, mensagem]) => mensagem))].join(' ');
}
