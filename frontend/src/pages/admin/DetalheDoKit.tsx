import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { Aviso, Cartao, classeDaLinha, classeDoBotaoSecundario, classeDoCabecalho, EstadoDaCarga, Tabela, Titulo } from '../../components/admin/Pecas.tsx';
import { ehDeGeracao } from '../../components/admin/cadastro/CamposDoProduto.tsx';
import { CampoDeSelecao, CampoDeTexto } from '../../components/formulario/Campos.tsx';
import { NOMES_DA_BASE, NOMES_DO_TIPO_DE_PRODUTO, precoPorUnidade } from '../../dados/cadastro.ts';
import { mensagemGeral, useAcao } from '../../hooks/useAcao.ts';
import { useCarregar } from '../../hooks/useCarregar.ts';
import { useTituloDaPagina } from '../../hooks/useTituloDaPagina.ts';
import {
  alterarItemDoKit, alterarKit, buscarKit, incluirItemNoKit, listarProdutos, removerItemDoKit, type BaseDoItemDoKit, type ItemDoKit, type Kit, type Produto, type TipoDeProduto,
} from '../../services/api.ts';
import { formatarNumero } from '../../utils/formatar.ts';
import { lerNumero } from '../../utils/numeros.ts';
import { SituacaoDoKit } from './Kits.tsx';

const BASES_DE_MATERIAL = ['por_projeto', 'por_modulo', 'por_kwp', 'por_inversor'] as const satisfies BaseDoItemDoKit[];
const classeDoLink = 'inline-flex min-h-11 items-center text-sm font-semibold text-brand-blue underline underline-offset-4 disabled:opacity-60';

export function DetalheDoKit() {
  const { id = '' } = useParams();
  const kit = useCarregar(() => buscarKit(Number(id)), id);
  const produtos = useCarregar(listarProdutos, 'produtos-do-kit');
  useTituloDaPagina(`${kit.dados?.nome ?? 'Kit'} — Solar Gestão`);

  return (
    <>
      <Link to="/admin/kits" className="site-link mb-2">← Kits</Link>
      <EstadoDaCarga carregando={(kit.carregando && !kit.dados) || (produtos.carregando && !produtos.dados)} erro={kit.erro ?? produtos.erro}
        aoTentarDeNovo={() => { kit.recarregar(); produtos.recarregar(); }} />
      {kit.dados && produtos.dados && <ConteudoDoKit key={kit.dados.id} inicial={kit.dados} produtos={produtos.dados} />}
    </>
  );
}

// Cada alteração devolve o kit inteiro, e a tela troca o que mostra.
function ConteudoDoKit({ inicial, produtos }: { inicial: Kit; produtos: Produto[] }) {
  const [kit, setKit] = useState(inicial);
  // O módulo primeiro, e os inversores do menor para o maior.
  const geracao = kit.itens.filter((item) => item.base === 'dimensionamento')
    .sort((a, b) => Number(a.equipamento.tipo === 'inversor') - Number(b.equipamento.tipo === 'inversor') || (a.equipamento.potenciaW ?? 0) - (b.equipamento.potenciaW ?? 0));
  const outros = kit.itens.filter((item) => item.base !== 'dimensionamento');
  return (
    <>
      <Titulo sobre="Kit" acoes={<SituacaoDoKit kit={kit} />}>{kit.nome}</Titulo>
      <div className="flex flex-col gap-8">
        <EstadoDoKit kit={kit} aoMudar={setKit} />
        <DadosDoKit key={`${kit.nome}-${kit.descricao}`} kit={kit} aoMudar={setKit} />
        <section aria-labelledby="titulo-geracao">
          <h2 id="titulo-geracao" className="font-heading text-lg font-medium text-brand-blue">Módulo e inversores</h2>
          <p className="mt-1 mb-4 max-w-3xl text-sm text-muted-foreground">
            Um módulo e inversores de potências diferentes. A quantidade de módulos vem do dimensionamento, que também escolhe o inversor compatível.
          </p>
          <ItensDoKit kitId={kit.id} itens={geracao} comRegra={false} aoMudar={setKit} />
        </section>
        <section aria-labelledby="titulo-materiais">
          <h2 id="titulo-materiais" className="font-heading text-lg font-medium text-brand-blue">Materiais, serviços e mão de obra</h2>
          <p className="mt-1 mb-4 max-w-3xl text-sm text-muted-foreground">
            Quantidade = fator × base, arredondada para cima: no múltiplo de venda do produto; sem ele, na unidade inteira, ou com 2 casas no produto fracionável.
            Por projeto e por inversor contam 1; por módulo, o número de módulos; por kWp, a potência instalada.
          </p>
          <ItensDoKit kitId={kit.id} itens={outros} comRegra aoMudar={setKit} />
        </section>
        <IncluirItem kit={kit} produtos={produtos} aoMudar={setKit} />
      </div>
    </>
  );
}

// O padrão não se desativa: sem ele, o simulador público não calcula o investimento.
function EstadoDoKit({ kit, aoMudar }: { kit: Kit; aoMudar: (kit: Kit) => void }) {
  const { executar, ocupado, erro } = useAcao();
  const mudar = async (mudanca: { ativo?: boolean; padrao?: true }) => {
    const salvo = await executar(() => alterarKit(kit.id, mudanca));
    if (salvo) aoMudar(salvo);
  };
  return (
    <div className="flex flex-col gap-3 text-sm">
      {!kit.completo && <p className="font-semibold text-red-800">Falta um módulo ou um inversor ativo: sem os dois, o kit não pode ser o padrão do simulador.</p>}
      {kit.padrao
        ? <p className="text-muted-foreground">É o kit do simulador público: não pode ser desativado nem ficar sem módulo ou sem o último inversor. Para trocar, marque outro kit como padrão.</p>
        : (
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => mudar({ padrao: true })} disabled={ocupado || !kit.ativo || !kit.completo} className={classeDoBotaoSecundario}>Tornar padrão do simulador</button>
            <button type="button" onClick={() => mudar({ ativo: !kit.ativo })} disabled={ocupado} className={classeDoBotaoSecundario}>{kit.ativo ? 'Desativar' : 'Ativar'}</button>
          </div>
        )}
      {mensagemGeral(erro) && <Aviso>{mensagemGeral(erro)}</Aviso>}
    </div>
  );
}

function DadosDoKit({ kit, aoMudar }: { kit: Kit; aoMudar: (kit: Kit) => void }) {
  const [campos, setCampos] = useState({ nome: kit.nome, descricao: kit.descricao ?? '' });
  const { executar, ocupado, erro } = useAcao();
  const mudou = campos.nome.trim() !== kit.nome || campos.descricao.trim() !== (kit.descricao ?? '');

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const salvo = await executar(() => alterarKit(kit.id, { nome: campos.nome.trim(), descricao: campos.descricao.trim() || null }));
    if (salvo) aoMudar(salvo);
  }

  return (
    <Cartao>
      <form onSubmit={salvar} noValidate className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoDeTexto id="kit-nome" rotulo="Nome" value={campos.nome} erro={erro?.campos.nome} onChange={(evento) => setCampos({ ...campos, nome: evento.target.value })} />
          <CampoDeTexto id="kit-descricao" rotulo="Descrição (opcional)" value={campos.descricao} erro={erro?.campos.descricao} onChange={(evento) => setCampos({ ...campos, descricao: evento.target.value })} />
        </div>
        {mensagemGeral(erro, ['nome', 'descricao']) && <Aviso>{mensagemGeral(erro, ['nome', 'descricao'])}</Aviso>}
        <button type="submit" disabled={ocupado || !mudou} className={classeDoBotaoSecundario + ' self-start'}>{ocupado ? 'Salvando…' : 'Salvar nome e descrição'}</button>
      </form>
    </Cartao>
  );
}

function ItensDoKit({ kitId, itens, comRegra, aoMudar }: { kitId: number; itens: ItemDoKit[]; comRegra: boolean; aoMudar: (kit: Kit) => void }) {
  if (itens.length === 0) return <p className="text-sm text-muted-foreground">Nenhum item.</p>;
  return (
    <Tabela legenda={comRegra ? 'Materiais, serviços e mão de obra do kit' : 'Módulo e inversores do kit'}>
      <thead className={classeDoCabecalho}>
        <tr><th scope="col">Produto</th><th scope="col">{comRegra ? 'Regra de quantidade' : 'Tipo'}</th><th scope="col" className="text-right">Preço de custo</th><th scope="col"><span className="sr-only">Ações</span></th></tr>
      </thead>
      <tbody>{itens.map((item) => <LinhaDoItem key={`${item.id}-${item.base}-${item.fator}`} kitId={kitId} item={item} aoMudar={aoMudar} />)}</tbody>
    </Tabela>
  );
}

// "Inversor de 12 kW", "Módulo de 550 W".
function descreverTipo(equipamento: ItemDoKit['equipamento']): string {
  if (equipamento.potenciaW === null) return NOMES_DO_TIPO_DE_PRODUTO[equipamento.tipo];
  const kw = equipamento.potenciaW / 1000;
  const potencia = equipamento.tipo === 'modulo' ? `${formatarNumero(equipamento.potenciaW)} W` : `${formatarNumero(kw, Number.isInteger(kw) ? 0 : 1)} kW`;
  return `${NOMES_DO_TIPO_DE_PRODUTO[equipamento.tipo]} de ${potencia}`;
}

function LinhaDoItem({ kitId, item, aoMudar }: { kitId: number; item: ItemDoKit; aoMudar: (kit: Kit) => void }) {
  const remocao = useAcao();
  async function remover() {
    const salvo = await remocao.executar(() => removerItemDoKit(kitId, item.id));
    if (salvo) aoMudar(salvo);
  }
  const { equipamento } = item;
  return (
    <tr className={classeDaLinha}>
      <td>
        <span className={equipamento.ativo ? '' : 'text-muted-foreground'}>{equipamento.nome}{!equipamento.ativo && ' (inativo)'}</span>
        {mensagemGeral(remocao.erro) && <div className="mt-2"><Aviso>{mensagemGeral(remocao.erro)}</Aviso></div>}
      </td>
      <td className="whitespace-nowrap">{item.base === 'dimensionamento' ? descreverTipo(equipamento) : <RegraDoItem kitId={kitId} item={item} aoMudar={aoMudar} />}</td>
      <td className="text-right whitespace-nowrap tabular-nums">{precoPorUnidade(equipamento.preco, equipamento.unidade)}</td>
      <td><button type="button" onClick={remover} disabled={remocao.ocupado} className={classeDoLink}>Remover<span className="sr-only"> {equipamento.nome}</span></button></td>
    </tr>
  );
}

const fatorParaCampo = (fator: number) => formatarNumero(fator, Number.isInteger(fator) ? 0 : 2);

function RegraDoItem({ kitId, item, aoMudar }: { kitId: number; item: ItemDoKit; aoMudar: (kit: Kit) => void }) {
  const [base, setBase] = useState(item.base);
  const [fator, setFator] = useState(fatorParaCampo(item.fator));
  const { executar, ocupado, erro } = useAcao();
  const mudou = base !== item.base || lerNumero(fator) !== item.fator;

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const salvo = await executar(() => alterarItemDoKit(kitId, item.id, { base, fator: lerNumero(fator) }));
    if (salvo) aoMudar(salvo);
  }

  return (
    <form onSubmit={salvar} noValidate className="flex flex-wrap items-center gap-2">
      <label htmlFor={`fator-${item.id}`} className="sr-only">Fator de {item.equipamento.nome}</label>
      <input id={`fator-${item.id}`} inputMode="decimal" value={fator} onChange={(evento) => setFator(evento.target.value)} aria-invalid={Boolean(erro)} aria-describedby={erro ? `erro-fator-${item.id}` : undefined}
        className="min-h-11 w-20 rounded-sm border border-border px-2 text-right tabular-nums" />
      <span aria-hidden="true">×</span>
      <label htmlFor={`base-${item.id}`} className="sr-only">Base de {item.equipamento.nome}</label>
      <select id={`base-${item.id}`} value={base} onChange={(evento) => setBase(evento.target.value as BaseDoItemDoKit)} className="min-h-11 rounded-sm border border-border bg-white px-2">
        {BASES_DE_MATERIAL.map((opcao) => <option key={opcao} value={opcao}>{NOMES_DA_BASE[opcao]}</option>)}
      </select>
      {mudou && <button type="submit" disabled={ocupado} className={classeDoLink}>Salvar</button>}
      {erro && <p id={`erro-fator-${item.id}`} className="w-full text-xs text-red-800">{mensagemGeral(erro)}</p>}
    </form>
  );
}

// Só produtos ativos que ainda não estão no kit. Módulo e inversor entram sem regra.
function IncluirItem({ kit, produtos, aoMudar }: { kit: Kit; produtos: Produto[]; aoMudar: (kit: Kit) => void }) {
  const [campos, setCampos] = useState({ produtoId: '', base: 'por_projeto' as BaseDoItemDoKit, fator: '1' });
  const { executar, ocupado, erro } = useAcao();
  const noKit = new Set(kit.itens.map((item) => item.equipamento.id));
  const disponiveis = produtos.filter((produto) => produto.ativo && !noKit.has(produto.id));
  const escolhido = disponiveis.find((produto) => String(produto.id) === campos.produtoId);
  const comRegra = escolhido !== undefined && !ehDeGeracao(escolhido.tipo);

  async function incluir(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const salvo = await executar(() => incluirItemNoKit(kit.id, { equipamentoId: Number(campos.produtoId), ...(comRegra && { base: campos.base, fator: lerNumero(campos.fator) }) }));
    if (!salvo) return;
    setCampos({ produtoId: '', base: 'por_projeto', fator: '1' });
    aoMudar(salvo);
  }

  return (
    <Cartao>
      <h2 className="mb-5 font-heading text-lg font-medium text-brand-blue">Incluir item</h2>
      <form onSubmit={incluir} noValidate className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <CampoDeSelecao id="item-produto" rotulo="Produto" value={campos.produtoId} erro={erro?.campos.equipamentoId} onChange={(evento) => setCampos({ ...campos, produtoId: evento.target.value })}>
              <option value="">Escolha o produto</option>
              {(Object.keys(NOMES_DO_TIPO_DE_PRODUTO) as TipoDeProduto[]).filter((tipo) => disponiveis.some((produto) => produto.tipo === tipo)).map((tipo) => (
                <optgroup key={tipo} label={NOMES_DO_TIPO_DE_PRODUTO[tipo]}>
                  {disponiveis.filter((produto) => produto.tipo === tipo).map((produto) => <option key={produto.id} value={produto.id}>{produto.nome}</option>)}
                </optgroup>
              ))}
            </CampoDeSelecao>
          </div>
          {comRegra && (
            <>
              <CampoDeSelecao id="item-base" rotulo="Base" value={campos.base} erro={erro?.campos.base} onChange={(evento) => setCampos({ ...campos, base: evento.target.value as BaseDoItemDoKit })}>
                {BASES_DE_MATERIAL.map((opcao) => <option key={opcao} value={opcao}>{NOMES_DA_BASE[opcao]}</option>)}
              </CampoDeSelecao>
              <CampoDeTexto id="item-fator" rotulo="Fator" inputMode="decimal" value={campos.fator} erro={erro?.campos.fator} onChange={(evento) => setCampos({ ...campos, fator: evento.target.value })}
                ajuda="Quantidade por unidade da base, maior que zero." />
            </>
          )}
        </div>
        {mensagemGeral(erro, comRegra ? ['equipamentoId', 'base', 'fator'] : ['equipamentoId']) && <Aviso>{mensagemGeral(erro, comRegra ? ['equipamentoId', 'base', 'fator'] : ['equipamentoId'])}</Aviso>}
        <button type="submit" disabled={ocupado || !escolhido} className={classeDoBotaoSecundario + ' self-start'}>{ocupado ? 'Incluindo…' : 'Incluir no kit'}</button>
      </form>
    </Cartao>
  );
}
