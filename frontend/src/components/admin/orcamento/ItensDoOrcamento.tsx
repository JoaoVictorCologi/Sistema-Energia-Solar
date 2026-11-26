import { useState, type FormEvent } from 'react';
import { formatarQuantidade, NOMES_DA_BASE, NOMES_DO_TIPO_DE_PRODUTO, precoPorUnidade } from '../../../dados/cadastro.ts';
import { mensagemGeral, useAcao } from '../../../hooks/useAcao.ts';
import { useCarregar } from '../../../hooks/useCarregar.ts';
import {
  alterarItemDaProposta, buscarMercadologico, editarProposta, ErroDaApi, incluirItemNaProposta, listarKits, listarProdutos, removerItemDaProposta, voltarAoKit,
  type ItemDaProposta, type KitResumido, type Produto, type Proposta,
} from '../../../services/api.ts';
import { formatarReais } from '../../../utils/formatar.ts';
import { categoriasDeProduto, type CategoriaDeProduto } from '../../../utils/mercadologico.ts';
import { lerNumero } from '../../../utils/numeros.ts';
import { CampoDeSelecao, CampoDeTexto } from '../../formulario/Campos.tsx';
import { Alertas } from '../../simulador/BlocosDoResultado.tsx';
import { Aviso, BotaoComConfirmacao, Cartao, classeDaLinha, classeDoBotaoSecundario, classeDoCabecalho, EstadoDaCarga, Tabela } from '../Pecas.tsx';
import { kitsDisponiveis, nomeDoKit } from './kitsDoOrcamento.ts';

type AoAtualizar = (proposta: Proposta) => void;

// Avisos que pedem para conferir a lista. Não bloqueiam o orçamento.
const ALERTAS_DA_LISTA = new Set(['MODULOS_DIFERENTES', 'RAZAO_CC_CA_FORA_DA_FAIXA', 'CEIFAMENTO', 'ACIMA_DA_MICROGERACAO', 'GERACAO_ACIMA_DO_CONSUMO', 'GERACAO_ABAIXO_DO_CONSUMO']);

const classeDoLink = 'inline-flex min-h-11 items-center px-1 text-sm font-semibold text-brand-blue underline underline-offset-4 disabled:opacity-60';

interface Catalogo {
  produtos: Produto[];
  categorias: CategoriaDeProduto[];
}

async function buscarCatalogo(): Promise<Catalogo> {
  const [produtos, arvore] = await Promise.all([listarProdutos(), buscarMercadologico()]);
  return { produtos, categorias: categoriasDeProduto(arvore) };
}

// Mesmo formato do erro da API, para aparecer no mesmo lugar.
const erroDaTela = (campo: string, mensagem: string) => new ErroDaApi(400, 'ENTRADA_INVALIDA', mensagem, { [campo]: mensagem });

// A API recusaria com uma mensagem sobre número, pouco clara aqui.
function conferirQuantidade(quantidade: number, fracionavel: boolean): string | null {
  if (!Number.isFinite(quantidade) || quantidade <= 0) return 'Informe uma quantidade maior que zero.';
  if (!fracionavel && !Number.isInteger(quantidade)) return 'Este produto vai em quantidade inteira.';
  return null;
}

// A lista é do orçamento: nasce do kit e a equipe edita. Cada alteração devolve o orçamento inteiro, já recalculado.
export function ItensDoOrcamento({ proposta, aoAtualizar }: { proposta: Proposta; aoAtualizar: AoAtualizar }) {
  const catalogo = useCarregar(buscarCatalogo, 'catalogo-do-orcamento');
  const kits = useCarregar(listarKits, 'kits-do-orcamento');
  const kit = kits.dados?.find((item) => item.id === proposta.escolhas.kitId);
  const alertas = proposta.alertas.filter((alerta) => ALERTAS_DA_LISTA.has(alerta.codigo));

  return (
    <Cartao className="flex flex-col gap-5">
      <div>
        <h2 className="font-heading text-lg font-medium text-brand-blue">Itens do orçamento</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          {kit ? `Montada a partir de “${kit.nome}”. ` : ''}Os itens do kit acompanham o sistema; os manuais ficam como a equipe deixou.
          O inversor é escolhido ao montar a lista: se o sistema mudar, confira os avisos. Valores de custo, sem a margem.
        </p>
      </div>
      <KitDaLista proposta={proposta} kits={kits.dados ?? []} kitAtual={kit} aoAtualizar={aoAtualizar} />
      <Alertas alertas={alertas} className="" />
      <TabelaDeItens proposta={proposta} catalogo={catalogo.dados} aoAtualizar={aoAtualizar} />
      <EstadoDaCarga carregando={catalogo.carregando && !catalogo.dados} erro={catalogo.erro} aoTentarDeNovo={catalogo.recarregar} />
      {catalogo.dados && <IncluirProduto proposta={proposta} catalogo={catalogo.dados} aoAtualizar={aoAtualizar} />}
    </Cartao>
  );
}

// Trocar o kit e voltar ao kit refazem a lista e descartam as edições: os dois pedem confirmação.
function KitDaLista({ proposta, kits, kitAtual, aoAtualizar }: { proposta: Proposta; kits: KitResumido[]; kitAtual?: KitResumido; aoAtualizar: AoAtualizar }) {
  const [kitId, setKitId] = useState('');
  const { executar, ocupado, erro } = useAcao();
  const outros = kitsDisponiveis(kits).filter((kit) => kit.id !== proposta.escolhas.kitId);

  async function refazer(acao: () => Promise<Proposta>) {
    const salva = await executar(acao);
    if (salva) { setKitId(''); aoAtualizar(salva); }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-80">
          <CampoDeSelecao id="orcamento-outro-kit" rotulo="Refazer a lista por outro kit" value={kitId} erro={erro?.campos.kitId} onChange={(evento) => setKitId(evento.target.value)}>
            <option value="">Escolha o kit</option>
            {outros.map((kit) => <option key={kit.id} value={kit.id}>{nomeDoKit(kit)}</option>)}
          </CampoDeSelecao>
        </div>
        <BotaoComConfirmacao rotulo="Trocar o kit" pergunta="A lista será refeita, sem as edições. Trocar?" ocupado={ocupado || !kitId}
          aoConfirmar={() => refazer(() => editarProposta(proposta.id, { kitId: Number(kitId) }))} />
        <BotaoComConfirmacao rotulo="Voltar ao kit" pergunta={`Descartar as edições e refazer a lista pelo kit${kitAtual ? ` ${kitAtual.nome}` : ''}?`} ocupado={ocupado}
          aoConfirmar={() => refazer(() => voltarAoKit(proposta.id))} />
      </div>
      {mensagemGeral(erro, ['kitId']) && <Aviso>{mensagemGeral(erro, ['kitId'])}</Aviso>}
    </div>
  );
}

// Agrupada por departamento, na ordem da lista: módulo e inversor primeiro.
function TabelaDeItens({ proposta, catalogo, aoAtualizar }: { proposta: Proposta; catalogo: Catalogo | null; aoAtualizar: AoAtualizar }) {
  const itens = proposta.itens ?? [];
  if (itens.length === 0) return <p className="text-sm text-muted-foreground">A lista está vazia. Use “Voltar ao kit” para montá-la pelo kit.</p>;
  const departamentos = [...new Set(itens.map((item) => item.departamento))];
  return (
    <Tabela legenda="Itens do orçamento, com custo">
      <thead className={classeDoCabecalho}>
        <tr>
          <th scope="col">Produto</th><th scope="col">Origem</th><th scope="col">Quantidade</th>
          <th scope="col" className="text-right">Custo unitário</th><th scope="col" className="text-right">Custo</th><th scope="col"><span className="sr-only">Ações</span></th>
        </tr>
      </thead>
      {departamentos.map((departamento) => (
        <tbody key={departamento} className="border-b border-border">
          <tr><th scope="rowgroup" colSpan={6} className="pt-4 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{departamento}</th></tr>
          {itens.filter((item) => item.departamento === departamento).map((item) => (
            <LinhaDoItem key={`${item.id}-${item.equipamentoId}-${item.quantidade}`} proposta={proposta} item={item} catalogo={catalogo} aoAtualizar={aoAtualizar} />
          ))}
        </tbody>
      ))}
      {proposta.precos.subtotal !== undefined && (
        <tfoot>
          <tr><th scope="row" colSpan={4} className="py-3 pr-4 text-right font-semibold">Custo dos itens</th><td className="py-3 pr-4 text-right font-semibold tabular-nums">{formatarReais(proposta.precos.subtotal)}</td><td /></tr>
        </tfoot>
      )}
    </Tabela>
  );
}

// O inversor do kit é escolhido uma vez, ao montar a lista, e não muda com o sistema: só o módulo segue o dimensionamento.
function descreverRegra({ tipo, base, fator }: ItemDaProposta): string | null {
  if (base === null) return null;
  if (base === 'dimensionamento') return tipo === 'inversor' ? 'escolhido ao montar a lista' : NOMES_DA_BASE[base];
  return `${formatarQuantidade(fator ?? 1)} × ${NOMES_DA_BASE[base]}`;
}

function SeloDaOrigem({ item }: { item: ItemDaProposta }) {
  if (item.origem === 'manual') {
    return <span className="inline-flex rounded-sm border border-brand-orange/50 bg-brand-orange/10 px-2 py-0.5 text-xs font-semibold text-brand-ink">Manual</span>;
  }
  return (
    <span className="flex flex-col items-start gap-1">
      <span className="inline-flex rounded-sm bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-blue">Do kit</span>
      {descreverRegra(item) && <span className="text-xs whitespace-nowrap text-muted-foreground">{descreverRegra(item)}</span>}
    </span>
  );
}

function LinhaDoItem({ proposta, item, catalogo, aoAtualizar }: { proposta: Proposta; item: ItemDaProposta; catalogo: Catalogo | null; aoAtualizar: AoAtualizar }) {
  const [trocando, setTrocando] = useState(false);
  const remocao = useAcao();
  const inativo = catalogo?.produtos.find((produto) => produto.id === item.equipamentoId)?.ativo === false;

  async function remover() {
    const salva = await remocao.executar(() => removerItemDaProposta(proposta.id, item.id));
    if (salva) aoAtualizar(salva);
  }

  return (
    <>
      <tr className={classeDaLinha}>
        <td>
          <span className="font-medium">{item.nome}</span>
          {inativo && <span className="font-semibold text-red-800"> (inativo no cadastro: troque ou retire)</span>}
          {item.codigo && <span className="block text-xs text-muted-foreground">{item.codigo}</span>}
          {mensagemGeral(remocao.erro) && <div className="mt-2"><Aviso>{mensagemGeral(remocao.erro)}</Aviso></div>}
        </td>
        <td><SeloDaOrigem item={item} /></td>
        <td><QuantidadeDoItem proposta={proposta} item={item} aoAtualizar={aoAtualizar} /></td>
        <td className="text-right whitespace-nowrap tabular-nums">{precoPorUnidade(item.precoUnitario, item.unidade)}</td>
        <td className="text-right whitespace-nowrap tabular-nums">{formatarReais(item.custo)}</td>
        <td className="whitespace-nowrap">
          <button type="button" onClick={() => setTrocando(!trocando)} aria-expanded={trocando} disabled={!catalogo} className={classeDoLink}>Trocar<span className="sr-only"> {item.nome}</span></button>
          <button type="button" onClick={remover} disabled={remocao.ocupado} className={classeDoLink}>Retirar<span className="sr-only"> {item.nome}</span></button>
        </td>
      </tr>
      {trocando && catalogo && (
        <tr className="border-b border-border bg-brand-soft/40">
          <td colSpan={6} className="py-3 pr-4"><TrocaDoProduto proposta={proposta} item={item} catalogo={catalogo} aoAtualizar={aoAtualizar} aoFechar={() => setTrocando(false)} /></td>
        </tr>
      )}
    </>
  );
}

function QuantidadeDoItem({ proposta, item, aoAtualizar }: { proposta: Proposta; item: ItemDaProposta; aoAtualizar: AoAtualizar }) {
  const [texto, setTexto] = useState(formatarQuantidade(item.quantidade));
  const { executar, ocupado, erro, setErro } = useAcao();
  const mudou = lerNumero(texto) !== item.quantidade;
  const mensagem = mensagemGeral(erro);

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const quantidade = lerNumero(texto);
    const problema = conferirQuantidade(quantidade, item.fracionavel);
    if (problema) return setErro(erroDaTela('quantidade', problema));
    const salva = await executar(() => alterarItemDaProposta(proposta.id, item.id, { quantidade }));
    if (salva) aoAtualizar(salva);
  }

  return (
    <form onSubmit={salvar} noValidate className="flex flex-wrap items-center gap-2">
      <label htmlFor={`quantidade-${item.id}`} className="sr-only">Quantidade de {item.nome}, em {item.unidade}</label>
      <span className="inline-flex items-center gap-2 whitespace-nowrap">
        <input id={`quantidade-${item.id}`} inputMode={item.fracionavel ? 'decimal' : 'numeric'} value={texto} onChange={(evento) => setTexto(evento.target.value)}
          aria-invalid={Boolean(mensagem)} aria-describedby={mensagem ? `erro-quantidade-${item.id}` : undefined}
          className="min-h-11 w-20 rounded-sm border border-border px-2 text-right tabular-nums" />
        <span className="text-muted-foreground">{item.unidade}</span>
      </span>
      {mudou && <button type="submit" disabled={ocupado} className={classeDoLink}>{ocupado ? 'Salvando…' : 'Salvar'}</button>}
      {mensagem && <p id={`erro-quantidade-${item.id}`} className="w-full max-w-48 text-xs text-red-800">{mensagem}</p>}
    </form>
  );
}

// Agrupados pelo caminho no mercadológico, com o custo por unidade.
function OpcoesDeProduto({ produtos, categorias }: { produtos: Produto[]; categorias: CategoriaDeProduto[] }) {
  const caminhoDe = new Map(categorias.map((categoria) => [categoria.id, categoria.caminho]));
  const caminho = (produto: Produto) => caminhoDe.get(produto.categoriaId) ?? 'Sem categoria';
  const grupos = [...new Set(produtos.map(caminho))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return grupos.map((grupo) => (
    <optgroup key={grupo} label={grupo}>
      {produtos.filter((produto) => caminho(produto) === grupo).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map((produto) => (
        <option key={produto.id} value={produto.id}>{produto.nome} — {precoPorUnidade(produto.preco, produto.unidade)}</option>
      ))}
    </optgroup>
  ));
}

const produtosForaDaLista = (catalogo: Catalogo, proposta: Proposta) => {
  const naLista = new Set((proposta.itens ?? []).map((item) => item.equipamentoId));
  return catalogo.produtos.filter((produto) => produto.ativo && !naLista.has(produto.id));
};

// Troca por outro produto do mesmo tipo. A quantidade fica a mesma, e o item passa a manual.
function TrocaDoProduto({ proposta, item, catalogo, aoAtualizar, aoFechar }: {
  proposta: Proposta; item: ItemDaProposta; catalogo: Catalogo; aoAtualizar: AoAtualizar; aoFechar: () => void;
}) {
  const [produtoId, setProdutoId] = useState('');
  const { executar, ocupado, erro } = useAcao();
  const opcoes = produtosForaDaLista(catalogo, proposta).filter((produto) => produto.tipo === item.tipo);

  async function trocar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const salva = await executar(() => alterarItemDaProposta(proposta.id, item.id, { equipamentoId: Number(produtoId) }));
    if (salva) aoAtualizar(salva);
  }

  const cancelar = <button type="button" onClick={aoFechar} className={classeDoLink}>Cancelar</button>;
  if (opcoes.length === 0) return <p className="flex flex-wrap items-center gap-3 text-sm">Não há outro produto do tipo {NOMES_DO_TIPO_DE_PRODUTO[item.tipo].toLowerCase()} ativo fora da lista. {cancelar}</p>;
  return (
    <form onSubmit={trocar} noValidate className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-96">
          <CampoDeSelecao id={`troca-${item.id}`} rotulo={`Trocar ${item.nome} por`} value={produtoId} erro={erro?.campos.equipamentoId} onChange={(evento) => setProdutoId(evento.target.value)}
            ajuda="A quantidade fica a mesma, e o item passa a manual.">
            <option value="">Escolha o produto</option>
            <OpcoesDeProduto produtos={opcoes} categorias={catalogo.categorias} />
          </CampoDeSelecao>
        </div>
        <button type="submit" disabled={ocupado || !produtoId} className={classeDoBotaoSecundario}>{ocupado ? 'Trocando…' : 'Trocar'}</button>
        {cancelar}
      </div>
      {mensagemGeral(erro, ['equipamentoId']) && <Aviso>{mensagemGeral(erro, ['equipamentoId'])}</Aviso>}
    </form>
  );
}

// Qualquer produto ativo fora da lista, filtrado pelo departamento. Entra como manual, com a quantidade informada.
function IncluirProduto({ proposta, catalogo, aoAtualizar }: { proposta: Proposta; catalogo: Catalogo; aoAtualizar: AoAtualizar }) {
  const [departamentoId, setDepartamentoId] = useState('');
  const [produtoId, setProdutoId] = useState('');
  const [quantidade, setQuantidade] = useState('');
  const { executar, ocupado, erro, setErro } = useAcao();
  const categoriaDe = new Map(catalogo.categorias.map((categoria) => [categoria.id, categoria]));
  const disponiveis = produtosForaDaLista(catalogo, proposta);
  const departamentos = [...new Map(disponiveis.flatMap((produto) => {
    const categoria = categoriaDe.get(produto.categoriaId);
    return categoria ? [[categoria.departamentoId, categoria.caminho.split(' › ')[0]] as const] : [];
  })).entries()].sort(([, a], [, b]) => a.localeCompare(b, 'pt-BR'));
  const filtrados = departamentoId ? disponiveis.filter((produto) => String(categoriaDe.get(produto.categoriaId)?.departamentoId) === departamentoId) : disponiveis;
  const escolhido = filtrados.find((produto) => String(produto.id) === produtoId);

  async function incluir(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!escolhido) return setErro(erroDaTela('equipamentoId', 'Escolha o produto.'));
    const valor = lerNumero(quantidade);
    const problema = conferirQuantidade(valor, escolhido.fracionavel);
    if (problema) return setErro(erroDaTela('quantidade', problema));
    const salva = await executar(() => incluirItemNaProposta(proposta.id, { equipamentoId: escolhido.id, quantidade: valor }));
    if (!salva) return;
    setProdutoId('');
    setQuantidade('');
    aoAtualizar(salva);
  }

  return (
    <form onSubmit={incluir} noValidate className="flex flex-col gap-4 border-t border-border pt-5">
      <h3 className="font-semibold text-brand-ink">Incluir produto</h3>
      <div className="grid gap-4 md:grid-cols-[1fr_2fr_1fr]">
        <CampoDeSelecao id="incluir-departamento" rotulo="Departamento" value={departamentoId} onChange={(evento) => { setDepartamentoId(evento.target.value); setProdutoId(''); }}>
          <option value="">Todos</option>
          {departamentos.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
        </CampoDeSelecao>
        <CampoDeSelecao id="incluir-produto" rotulo="Produto" value={produtoId} erro={erro?.campos.equipamentoId} onChange={(evento) => setProdutoId(evento.target.value)}>
          <option value="">Escolha o produto</option>
          <OpcoesDeProduto produtos={filtrados} categorias={catalogo.categorias} />
        </CampoDeSelecao>
        <CampoDeTexto id="incluir-quantidade" rotulo={escolhido ? `Quantidade (${escolhido.unidade})` : 'Quantidade'} inputMode={escolhido?.fracionavel ? 'decimal' : 'numeric'}
          value={quantidade} erro={erro?.campos.quantidade} onChange={(evento) => setQuantidade(evento.target.value)}
          ajuda={escolhido ? (escolhido.fracionavel ? 'Até 2 casas decimais.' : 'Inteira.') : undefined} />
      </div>
      {mensagemGeral(erro, ['equipamentoId', 'quantidade']) && <Aviso>{mensagemGeral(erro, ['equipamentoId', 'quantidade'])}</Aviso>}
      <button type="submit" disabled={ocupado} className={classeDoBotaoSecundario + ' self-start'}>{ocupado ? 'Incluindo…' : 'Incluir no orçamento'}</button>
    </form>
  );
}
