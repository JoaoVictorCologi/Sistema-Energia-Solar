import { useState, type FormEvent } from 'react';
import { Aviso, Cartao, classeDoBotaoSecundario, Titulo } from '../../components/admin/Pecas.tsx';
import { CampoDeTexto } from '../../components/formulario/Campos.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { mensagemGeral, useAcao } from '../../hooks/useAcao.ts';
import { useTituloDaPagina } from '../../hooks/useTituloDaPagina.ts';
import { ErroDaApi, trocarMinhaSenha } from '../../services/api.ts';
import { ROTULOS_DO_PAPEL } from '../../utils/papeis.ts';

const CAMPOS_VAZIOS = { senhaAtual: '', novaSenha: '', confirmacao: '' };

// Conferência antes do envio, com as mesmas regras do backend, que valida de novo.
function conferirSenhas({ senhaAtual, novaSenha, confirmacao }: typeof CAMPOS_VAZIOS): Record<string, string> {
  const erros: Record<string, string> = {};
  if (!senhaAtual) erros.senhaAtual = 'Informe a senha atual.';
  if (novaSenha.length < 10 || novaSenha.length > 72) erros.novaSenha = 'A nova senha precisa ter de 10 a 72 caracteres.';
  else if (novaSenha === senhaAtual) erros.novaSenha = 'A nova senha precisa ser diferente da atual.';
  if (confirmacao !== novaSenha) erros.confirmacao = 'A confirmação não confere com a nova senha.';
  return erros;
}

// Troca da própria senha. Pede a senha atual, para uma sessão esquecida aberta não bastar para tomar a conta.
function TrocaDeSenha({ email }: { email: string }) {
  const [campos, setCampos] = useState(CAMPOS_VAZIOS);
  const [trocada, setTrocada] = useState(false);
  const { executar, ocupado, erro, setErro } = useAcao();
  const mudar = (mudanca: Partial<typeof CAMPOS_VAZIOS>) => { setCampos((atual) => ({ ...atual, ...mudanca })); setTrocada(false); };

  async function trocar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const encontrados = conferirSenhas(campos);
    if (Object.keys(encontrados).length > 0) { setErro(new ErroDaApi(400, 'ENTRADA_INVALIDA', '', encontrados)); return; }
    const pronto = await executar(async () => { await trocarMinhaSenha(campos.senhaAtual, campos.novaSenha); return true; });
    if (pronto) { setCampos(CAMPOS_VAZIOS); setTrocada(true); }
  }

  return (
    <Cartao>
      <h2 className="font-heading text-lg font-medium text-brand-blue">Trocar senha</h2>
      <p className="mt-1 text-sm text-muted-foreground">Depois da troca, esta sessão continua aberta e as outras sessões desta conta são encerradas.</p>
      <form onSubmit={trocar} noValidate className="mt-5 flex max-w-md flex-col gap-4">
        {/* Campo oculto para o gerenciador de senhas associar a nova senha à conta certa. */}
        <input type="email" autoComplete="username" value={email} readOnly hidden />
        <CampoDeTexto id="senha-atual" rotulo="Senha atual" type="password" autoComplete="current-password" value={campos.senhaAtual}
          erro={erro?.campos.senhaAtual} onChange={(evento) => mudar({ senhaAtual: evento.target.value })} />
        <CampoDeTexto id="nova-senha" rotulo="Nova senha" type="password" autoComplete="new-password" value={campos.novaSenha}
          erro={erro?.campos.novaSenha} ajuda="De 10 a 72 caracteres, diferente da atual." onChange={(evento) => mudar({ novaSenha: evento.target.value })} />
        <CampoDeTexto id="confirmacao" rotulo="Confirme a nova senha" type="password" autoComplete="new-password" value={campos.confirmacao}
          erro={erro?.campos.confirmacao} onChange={(evento) => mudar({ confirmacao: evento.target.value })} />
        {mensagemGeral(erro, ['senhaAtual', 'novaSenha', 'confirmacao']) && <Aviso>{mensagemGeral(erro, ['senhaAtual', 'novaSenha', 'confirmacao'])}</Aviso>}
        {trocada && <p role="status" className="text-sm font-semibold text-green-800">Senha alterada. As outras sessões abertas foram encerradas.</p>}
        <button type="submit" disabled={ocupado} className={classeDoBotaoSecundario + ' self-start'}>{ocupado ? 'Salvando…' : 'Trocar senha'}</button>
      </form>
    </Cartao>
  );
}

// Dados de quem está logado e a troca da própria senha, para todos os papéis.
export function MinhaConta() {
  useTituloDaPagina('Minha conta — Solar Gestão');
  const { usuario } = useAuth();
  if (!usuario) return null;

  return (
    <>
      <Titulo sobre="Área restrita">Minha conta</Titulo>
      <div className="flex flex-col gap-8">
        <Cartao>
          <dl className="grid gap-4 text-sm sm:grid-cols-3">
            <div><dt className="text-muted-foreground">Nome</dt><dd className="mt-1 font-medium">{usuario.nome}</dd></div>
            <div><dt className="text-muted-foreground">E-mail</dt><dd className="mt-1 font-medium break-all">{usuario.email}</dd></div>
            <div><dt className="text-muted-foreground">Papel</dt><dd className="mt-1 font-medium">{ROTULOS_DO_PAPEL[usuario.papel]}</dd></div>
          </dl>
          <p className="mt-4 text-sm text-muted-foreground">Nome, e-mail e papel são alterados pela gestão, em Usuários.</p>
        </Cartao>
        <TrocaDeSenha email={usuario.email} />
      </div>
    </>
  );
}
