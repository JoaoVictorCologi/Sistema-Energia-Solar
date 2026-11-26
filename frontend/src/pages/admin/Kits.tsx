import { Star } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Aviso, Cartao, classeDaLinha, classeDoBotaoSecundario, classeDoCabecalho, EstadoDaCarga, Tabela, Titulo } from '../../components/admin/Pecas.tsx';
import { CampoDeTexto } from '../../components/formulario/Campos.tsx';
import { mensagemGeral, useAcao } from '../../hooks/useAcao.ts';
import { useCarregar } from '../../hooks/useCarregar.ts';
import { useTituloDaPagina } from '../../hooks/useTituloDaPagina.ts';
import { criarKit, listarKits, type KitResumido } from '../../services/api.ts';

// Conjuntos de produtos de uma instalação, com a regra de quantidade de cada item. O padrão estima o investimento no simulador.
export function Kits() {
  useTituloDaPagina('Kits — Solar Gestão');
  const carga = useCarregar(listarKits, 'kits');

  return (
    <>
      <Titulo sobre="Produtos de uma instalação">Kits</Titulo>
      <p className="mb-6 max-w-3xl text-sm text-muted-foreground">
        O kit padrão é o que o simulador público usa para o investimento estimado: a soma dos itens, nas quantidades do sistema indicado, com a margem da
        configuração comercial. Cada orçamento nasce de um kit ativo, o padrão ou outro escolhido pela equipe, e depois a lista é editada no próprio orçamento.
      </p>
      <div className="flex flex-col gap-8">
        <NovoKit />
        <EstadoDaCarga carregando={carga.carregando && !carga.dados} erro={carga.erro} aoTentarDeNovo={carga.recarregar} />
        {carga.dados && (carga.dados.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum kit cadastrado.</p> : (
          <Tabela legenda="Kits cadastrados">
            <thead className={classeDoCabecalho}><tr><th scope="col">Kit</th><th scope="col">Descrição</th><th scope="col">Situação</th></tr></thead>
            <tbody>{carga.dados.map((kit) => <LinhaDoKit key={kit.id} kit={kit} />)}</tbody>
          </Tabela>
        ))}
      </div>
    </>
  );
}

export function SituacaoDoKit({ kit }: { kit: Pick<KitResumido, 'padrao' | 'ativo'> }) {
  if (kit.padrao) return <span className="inline-flex items-center gap-1 font-semibold text-brand-blue"><Star aria-hidden="true" className="size-4" /> Padrão do simulador</span>;
  return <span className={kit.ativo ? '' : 'text-muted-foreground'}>{kit.ativo ? 'Ativo' : 'Inativo'}</span>;
}

function LinhaDoKit({ kit }: { kit: KitResumido }) {
  return (
    <tr className={classeDaLinha}>
      <td><Link to={`/admin/kits/${kit.id}`} className="font-semibold text-brand-blue underline underline-offset-4">{kit.nome}</Link></td>
      <td className="text-muted-foreground">{kit.descricao ?? '—'}</td>
      <td className="whitespace-nowrap"><SituacaoDoKit kit={kit} /></td>
    </tr>
  );
}

// O kit nasce vazio e ativo; os itens entram no detalhe.
function NovoKit() {
  const navegar = useNavigate();
  const [campos, setCampos] = useState({ nome: '', descricao: '' });
  const { executar, ocupado, erro } = useAcao();

  async function criar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const kit = await executar(() => criarKit({ nome: campos.nome.trim(), ...(campos.descricao.trim() && { descricao: campos.descricao.trim() }) }));
    if (kit) navegar(`/admin/kits/${kit.id}`);
  }

  return (
    <Cartao>
      <h2 className="mb-5 font-heading text-lg font-medium text-brand-blue">Novo kit</h2>
      <form onSubmit={criar} noValidate className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoDeTexto id="kit-nome" rotulo="Nome" value={campos.nome} erro={erro?.campos.nome} onChange={(evento) => setCampos({ ...campos, nome: evento.target.value })} />
          <CampoDeTexto id="kit-descricao" rotulo="Descrição (opcional)" value={campos.descricao} erro={erro?.campos.descricao} onChange={(evento) => setCampos({ ...campos, descricao: evento.target.value })} />
        </div>
        {mensagemGeral(erro, ['nome', 'descricao']) && <Aviso>{mensagemGeral(erro, ['nome', 'descricao'])}</Aviso>}
        <button type="submit" disabled={ocupado} className={classeDoBotaoSecundario + ' self-start'}>{ocupado ? 'Criando…' : 'Criar e incluir itens'}</button>
      </form>
    </Cartao>
  );
}
