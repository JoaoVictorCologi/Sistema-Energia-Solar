import { Download, Trash2 } from 'lucide-react';
import { useRef } from 'react';
import { useNavigate } from 'react-router';
import { mensagemGeral, useAcao } from '../../hooks/useAcao.ts';
import { excluirCliente, exportarDadosDoCliente } from '../../services/api.ts';
import { Aviso, Cartao, classeDoBotaoPerigoso, classeDoBotaoSecundario } from './Pecas.tsx';

// Gera o arquivo no próprio navegador, com o nome que a API usa para o anexo.
async function baixarDados(id: number): Promise<true> {
  const dados = await exportarDadosDoCliente(id);
  const endereco = URL.createObjectURL(new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = endereco;
  link.download = `dados-do-cliente-${id}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(endereco), 0);
  return true;
}

const plural = (quantidade: number, singular: string, varios: string) => `${quantidade} ${quantidade === 1 ? singular : varios}`;

interface Propriedades {
  id: number;
  nome: string;
  simulacoes: number;
  orcamentos: number;
}

// Pedidos do titular (LGPD), só para a gestão: cópia dos dados e exclusão definitiva, com confirmação em diálogo.
export function DadosDoTitular({ id, nome, simulacoes, orcamentos }: Propriedades) {
  const navegar = useNavigate();
  const dialogo = useRef<HTMLDialogElement>(null);
  const exportacao = useAcao();
  const exclusao = useAcao();

  async function excluir() {
    const pronto = await exclusao.executar(async () => { await excluirCliente(id); return true; });
    if (pronto) navegar('/admin/clientes', { replace: true });
  }

  return (
    <Cartao>
      <h2 className="font-heading text-lg font-medium text-brand-blue">Dados do titular (LGPD)</h2>
      <p className="mt-1 text-sm text-muted-foreground">Atende os pedidos de cópia e de exclusão feitos pelo próprio cliente.</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" onClick={() => exportacao.executar(() => baixarDados(id))} disabled={exportacao.ocupado} className={classeDoBotaoSecundario}>
          <Download aria-hidden="true" className="size-4" /> {exportacao.ocupado ? 'Exportando…' : 'Exportar dados'}
        </button>
        <button type="button" onClick={() => dialogo.current?.showModal()} className={classeDoBotaoPerigoso}>
          <Trash2 aria-hidden="true" className="size-4" /> Excluir dados
        </button>
      </div>
      {mensagemGeral(exportacao.erro) && <div className="mt-3"><Aviso>{mensagemGeral(exportacao.erro)}</Aviso></div>}

      <dialog ref={dialogo} aria-labelledby="titulo-da-exclusao" className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-md bg-white p-6 text-brand-ink backdrop:bg-brand-deep/60 sm:p-8">
        <h2 id="titulo-da-exclusao" className="font-heading text-xl font-medium text-brand-blue">Excluir os dados de {nome}?</h2>
        <p className="mt-3 text-sm leading-relaxed">
          Serão apagados de vez o cadastro, {plural(simulacoes, 'simulação', 'simulações')} e {plural(orcamentos, 'orçamento', 'orçamentos')}
          {orcamentos > 0 && ', inclusive os aceitos'}. <strong className="font-semibold">Não há como desfazer.</strong>
        </p>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">Se o cliente pediu uma cópia, exporte os dados antes de excluir.</p>
        {/* O diálogo é modal e cobre o resto da página: o erro das duas ações aparece aqui dentro. */}
        {mensagemGeral(exportacao.erro) && <div className="mt-4"><Aviso>{mensagemGeral(exportacao.erro)}</Aviso></div>}
        {mensagemGeral(exclusao.erro) && <div className="mt-4"><Aviso>{mensagemGeral(exclusao.erro)}</Aviso></div>}
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={() => exportacao.executar(() => baixarDados(id))} disabled={exportacao.ocupado} className={classeDoBotaoSecundario}>
            <Download aria-hidden="true" className="size-4" /> {exportacao.ocupado ? 'Exportando…' : 'Exportar antes'}
          </button>
          <button type="button" onClick={excluir} disabled={exclusao.ocupado} className={classeDoBotaoPerigoso}>
            {exclusao.ocupado ? 'Excluindo…' : 'Excluir definitivamente'}
          </button>
          <button type="button" onClick={() => dialogo.current?.close()} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-muted-foreground underline underline-offset-4">
            Cancelar
          </button>
        </div>
      </dialog>
    </Cartao>
  );
}
