import { useState, type FormEvent } from 'react';
import { Aviso, Cartao, classeDoBotaoSecundario, EstadoDaCarga, Titulo } from '../../components/admin/Pecas.tsx';
import { CampoDeTexto } from '../../components/formulario/Campos.tsx';
import { mensagemGeral, useAcao } from '../../hooks/useAcao.ts';
import { useCarregar } from '../../hooks/useCarregar.ts';
import { useTituloDaPagina } from '../../hooks/useTituloDaPagina.ts';
import { alterarCategoria, buscarMercadologico, criarCategoria, type CategoriaDoMercadologico } from '../../services/api.ts';

const NOMES_DO_NIVEL = { 1: 'departamento', 2: 'categoria', 3: 'subcategoria' } as const;

const classeDoLink = 'inline-flex min-h-11 items-center text-sm font-semibold text-brand-blue underline underline-offset-4 disabled:opacity-60';

// Classificação dos produtos em até três níveis: departamento › categoria › subcategoria. A gestão ajusta a proposta inicial.
export function Mercadologico() {
  useTituloDaPagina('Mercadológico — Solar Gestão');
  const carga = useCarregar(buscarMercadologico, 'mercadologico');

  return (
    <>
      <Titulo sobre="Classificação dos produtos">Mercadológico</Titulo>
      <div className="mb-6 max-w-3xl text-sm text-muted-foreground">
        <p>Até três níveis: departamento › categoria › subcategoria. O produto fica numa categoria sem subcategorias, do segundo nível em diante.</p>
        <p className="mt-2">Categoria com produtos não ganha subcategorias, e só é desativada sem subcategorias nem produtos ativos. Nada é excluído: o que sai fica inativo.</p>
      </div>
      <div className="flex flex-col gap-6">
        <NovaCategoria rotulo="Novo departamento" aoCriar={carga.recarregar} />
        <EstadoDaCarga carregando={carga.carregando && !carga.dados} erro={carga.erro} aoTentarDeNovo={carga.recarregar} />
        {carga.dados?.map((departamento) => (
          <Cartao key={departamento.id}>
            <NoDaArvore categoria={departamento} aoMudar={carga.recarregar} />
          </Cartao>
        ))}
      </div>
    </>
  );
}

// Sem pai, nasce um departamento.
function NovaCategoria({ rotulo, paiId, aoCriar }: { rotulo: string; paiId?: number; aoCriar: () => void }) {
  const [nome, setNome] = useState('');
  const { executar, ocupado, erro } = useAcao();
  const id = `nova-categoria-${paiId ?? 'raiz'}`;

  async function criar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const pronto = await executar(async () => { await criarCategoria({ nome: nome.trim(), ...(paiId && { paiId }) }); return true; });
    if (!pronto) return;
    setNome('');
    aoCriar();
  }

  return (
    <form onSubmit={criar} noValidate className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 sm:max-w-sm">
          <CampoDeTexto id={id} rotulo={rotulo} value={nome} erro={erro?.campos.nome} onChange={(evento) => setNome(evento.target.value)} />
        </div>
        <button type="submit" disabled={ocupado} className={classeDoBotaoSecundario + (erro?.campos.nome ? ' mb-7' : '')}>{ocupado ? 'Criando…' : 'Criar'}</button>
      </div>
      {mensagemGeral(erro, ['nome']) && <Aviso>{mensagemGeral(erro, ['nome'])}</Aviso>}
    </form>
  );
}

function NoDaArvore({ categoria, aoMudar }: { categoria: CategoriaDoMercadologico; aoMudar: () => void }) {
  const [editando, setEditando] = useState<'nome' | 'filha' | null>(null);
  const { executar, ocupado, erro } = useAcao();
  const nivelDaFilha = (categoria.nivel + 1) as 2 | 3;

  async function alternarAtiva() {
    const pronto = await executar(async () => { await alterarCategoria(categoria.id, { ativa: !categoria.ativa }); return true; });
    if (pronto) aoMudar();
  }

  // Um nível de título por nível da árvore: departamento, categoria e subcategoria.
  const Cabecalho = (['h2', 'h3', 'h4'] as const)[categoria.nivel - 1];
  return (
    <div className={categoria.ativa ? '' : 'text-muted-foreground'}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Cabecalho className={(categoria.nivel === 1 ? 'font-heading text-lg font-medium ' : 'font-semibold ') + (categoria.ativa ? 'text-brand-blue' : '')}>
          {categoria.nome}{!categoria.ativa && ' (inativa)'}
        </Cabecalho>
        <button type="button" onClick={() => setEditando(editando === 'nome' ? null : 'nome')} className={classeDoLink}>Renomear</button>
        {categoria.nivel < 3 && categoria.ativa && (
          <button type="button" onClick={() => setEditando(editando === 'filha' ? null : 'filha')} className={classeDoLink}>Nova {NOMES_DO_NIVEL[nivelDaFilha]}</button>
        )}
        <button type="button" onClick={alternarAtiva} disabled={ocupado} className={classeDoLink}>{categoria.ativa ? 'Desativar' : 'Ativar'}</button>
      </div>
      {mensagemGeral(erro) && <div className="mt-2"><Aviso>{mensagemGeral(erro)}</Aviso></div>}
      {editando === 'nome' && <Renomear categoria={categoria} aoSalvar={() => { setEditando(null); aoMudar(); }} />}
      {editando === 'filha' && (
        <div className="mt-3"><NovaCategoria rotulo={`Nome da nova ${NOMES_DO_NIVEL[nivelDaFilha]} em ${categoria.nome}`} paiId={categoria.id} aoCriar={() => { setEditando(null); aoMudar(); }} /></div>
      )}
      {categoria.subcategorias.length > 0 && (
        <ul className="mt-3 flex flex-col gap-3 border-l border-border pl-4">
          {categoria.subcategorias.map((filha) => <li key={filha.id}><NoDaArvore categoria={filha} aoMudar={aoMudar} /></li>)}
        </ul>
      )}
    </div>
  );
}

function Renomear({ categoria, aoSalvar }: { categoria: CategoriaDoMercadologico; aoSalvar: () => void }) {
  const [nome, setNome] = useState(categoria.nome);
  const { executar, ocupado, erro } = useAcao();

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const pronto = await executar(async () => { await alterarCategoria(categoria.id, { nome: nome.trim() }); return true; });
    if (pronto) aoSalvar();
  }

  return (
    <form onSubmit={salvar} noValidate className="mt-3 flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 sm:max-w-sm">
          <CampoDeTexto id={`renomear-${categoria.id}`} rotulo={`Novo nome de ${categoria.nome}`} value={nome} erro={erro?.campos.nome} onChange={(evento) => setNome(evento.target.value)} />
        </div>
        <button type="submit" disabled={ocupado} className={classeDoBotaoSecundario + (erro?.campos.nome ? ' mb-7' : '')}>{ocupado ? 'Salvando…' : 'Salvar'}</button>
      </div>
      {mensagemGeral(erro, ['nome']) && <Aviso>{mensagemGeral(erro, ['nome'])}</Aviso>}
    </form>
  );
}
