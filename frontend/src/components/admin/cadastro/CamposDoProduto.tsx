import { Plus, X } from 'lucide-react';
import { CaixaDeAceite, CampoDeSelecao, CampoDeTexto, MensagemDeErro } from '../../formulario/Campos.tsx';
import { UNIDADES_COMUNS } from '../../../dados/cadastro.ts';
import type { Especificacao, MudancaDoProduto, Produto, TipoDeProduto } from '../../../services/api.ts';
import { formatarNumero } from '../../../utils/formatar.ts';
import type { CategoriaDeProduto } from '../../../utils/mercadologico.ts';
import { lerNumero } from '../../../utils/numeros.ts';

// Campos comuns a todo produto, no cadastro e na edição. Fabricante, modelo e potência ficam fora: não mudam depois do cadastro.

export interface CamposDoCadastro {
  nome: string;
  codigo: string;
  categoriaId: string;
  unidade: string;
  fracionavel: boolean;
  multiploDeVenda: string;
  registroInmetro: string;
  especificacoes: Especificacao[];
  preco: string;
}

export const CADASTRO_VAZIO: CamposDoCadastro = {
  nome: '', codigo: '', categoriaId: '', unidade: 'un', fracionavel: false, multiploDeVenda: '', registroInmetro: '', especificacoes: [], preco: '',
};

const MAXIMO_DE_ESPECIFICACOES = 20;

// Os campos que mostram o próprio erro (as especificações, embaixo do grupo); os demais vão para o aviso geral.
export const CAMPOS_COMUNS = ['nome', 'codigo', 'categoriaId', 'preco', 'unidade', 'multiploDeVenda', 'fracionavel', 'registroInmetro', 'especificacoes'];

export const ehDeGeracao = (tipo: TipoDeProduto) => tipo === 'modulo' || tipo === 'inversor';

export function camposDoProduto(produto: Produto): CamposDoCadastro {
  return {
    nome: produto.nome, codigo: produto.codigo ?? '', categoriaId: String(produto.categoriaId), unidade: produto.unidade, fracionavel: produto.fracionavel,
    multiploDeVenda: produto.multiploDeVenda === null ? '' : formatarNumero(produto.multiploDeVenda, Number.isInteger(produto.multiploDeVenda) ? 0 : 2),
    registroInmetro: produto.registroInmetro ?? '', especificacoes: produto.especificacoes, preco: formatarNumero(produto.preco, 2),
  };
}

// Linhas sem nome nem valor são ignoradas; a API recusa as que tiverem só um dos dois.
export function especificacoesPreenchidas(lista: Especificacao[]): Especificacao[] {
  return lista.map(({ nome, valor }) => ({ nome: nome.trim(), valor: valor.trim() })).filter(({ nome, valor }) => nome || valor);
}

// Campos vazios conferidos antes do envio: a API recusaria com uma mensagem sobre número, pouco clara aqui.
export function conferirCamposComuns(tipo: TipoDeProduto, campos: CamposDoCadastro): Record<string, string> {
  return {
    ...(!campos.categoriaId && { categoriaId: 'Escolha a categoria.' }),
    ...(!campos.preco.trim() && { preco: 'Informe o preço de custo.' }),
    ...(!ehDeGeracao(tipo) && !campos.nome.trim() && { nome: 'Informe o nome.' }),
    ...(!ehDeGeracao(tipo) && !campos.unidade.trim() && { unidade: 'Informe a unidade: un, m, kWp…' }),
  };
}

const textoOuNulo = (texto: string) => (texto.trim() ? texto.trim() : null);

// Só o que mudou vai para a API; campo opcional apagado vira null.
export function mudancasDoProduto(produto: Produto, campos: CamposDoCadastro): MudancaDoProduto {
  const antes = camposDoProduto(produto);
  const mudou = (campo: keyof CamposDoCadastro) => JSON.stringify(campos[campo]) !== JSON.stringify(antes[campo]);
  const especificacoes = especificacoesPreenchidas(campos.especificacoes);
  return {
    ...(mudou('nome') && campos.nome.trim() && { nome: campos.nome.trim() }),
    ...(mudou('codigo') && { codigo: textoOuNulo(campos.codigo) }),
    ...(mudou('categoriaId') && { categoriaId: Number(campos.categoriaId) }),
    ...(mudou('unidade') && campos.unidade.trim() && { unidade: campos.unidade.trim() }),
    ...(mudou('fracionavel') && { fracionavel: campos.fracionavel }),
    ...(mudou('multiploDeVenda') && { multiploDeVenda: campos.multiploDeVenda.trim() ? lerNumero(campos.multiploDeVenda) : null }),
    ...(mudou('registroInmetro') && { registroInmetro: textoOuNulo(campos.registroInmetro) }),
    ...(JSON.stringify(especificacoes) !== JSON.stringify(produto.especificacoes) && { especificacoes }),
    ...(mudou('preco') && { preco: lerNumero(campos.preco) }),
  };
}

// Agrupada por departamento. Categoria inativa só aparece se for a atual do produto.
export function SelecaoDeCategoria({ id, categorias, valor, aoMudar, erro }: {
  id: string; categorias: CategoriaDeProduto[]; valor: string; aoMudar: (valor: string) => void; erro?: string;
}) {
  const visiveis = categorias.filter((categoria) => categoria.ativa || String(categoria.id) === valor);
  const departamentos = [...new Set(visiveis.map((categoria) => categoria.caminho.split(' › ')[0]))];
  return (
    <CampoDeSelecao id={id} rotulo="Categoria" value={valor} erro={erro} onChange={(evento) => aoMudar(evento.target.value)}
      ajuda="Do mercadológico: só categorias sem subcategorias recebem produtos.">
      <option value="">Escolha a categoria</option>
      {departamentos.map((departamento) => (
        <optgroup key={departamento} label={departamento}>
          {visiveis.filter((categoria) => categoria.caminho.startsWith(`${departamento} › `)).map((categoria) => (
            <option key={categoria.id} value={categoria.id}>{categoria.caminho.slice(departamento.length + 3)}{categoria.ativa ? '' : ' (inativa)'}</option>
          ))}
        </optgroup>
      ))}
    </CampoDeSelecao>
  );
}

function EditorDeEspecificacoes({ prefixo, lista, aoMudar, erro }: { prefixo: string; lista: Especificacao[]; aoMudar: (lista: Especificacao[]) => void; erro?: string }) {
  const mudarLinha = (posicao: number, mudanca: Partial<Especificacao>) => aoMudar(lista.map((linha, indice) => (indice === posicao ? { ...linha, ...mudanca } : linha)));
  return (
    <fieldset aria-describedby={erro ? `erro-${prefixo}-especificacoes` : undefined}>
      <legend className="text-sm font-semibold text-brand-ink">Especificações</legend>
      <p className="mt-1 text-sm text-muted-foreground">Opcional: tensão, corrente, bitola, comprimento, garantia. Até {MAXIMO_DE_ESPECIFICACOES}.</p>
      <ul className="mt-2 flex flex-col gap-2">
        {lista.map((linha, posicao) => (
          <li key={posicao} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
            <input aria-label={`Nome da especificação ${posicao + 1}`} placeholder="Garantia" value={linha.nome} onChange={(evento) => mudarLinha(posicao, { nome: evento.target.value })}
              className="min-h-11 rounded-sm border border-border px-2 text-sm" />
            <input aria-label={`Valor da especificação ${posicao + 1}`} placeholder="12 anos" value={linha.valor} onChange={(evento) => mudarLinha(posicao, { valor: evento.target.value })}
              className="min-h-11 rounded-sm border border-border px-2 text-sm" />
            <button type="button" onClick={() => aoMudar(lista.filter((_, indice) => indice !== posicao))} aria-label={`Remover a especificação ${posicao + 1}`}
              className="inline-flex size-11 items-center justify-center rounded-sm text-muted-foreground hover:bg-brand-soft"><X aria-hidden="true" className="size-4" /></button>
          </li>
        ))}
      </ul>
      {lista.length < MAXIMO_DE_ESPECIFICACOES && (
        <button type="button" onClick={() => aoMudar([...lista, { nome: '', valor: '' }])} className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-blue underline underline-offset-4">
          <Plus aria-hidden="true" className="size-4" /> Adicionar especificação
        </button>
      )}
      <MensagemDeErro id={`erro-${prefixo}-especificacoes`} texto={erro} />
    </fieldset>
  );
}

// Erro de qualquer linha das especificações ("especificacoes.0.nome") aparece embaixo do grupo.
const erroDasEspecificacoes = (erros: Record<string, string>) => Object.entries(erros).find(([chave]) => chave.startsWith('especificacoes'))?.[1];

export function CamposComuns({ prefixo, tipo, campos, mudar, categorias, erros }: {
  prefixo: string; tipo: TipoDeProduto; campos: CamposDoCadastro; mudar: (mudanca: Partial<CamposDoCadastro>) => void;
  categorias: CategoriaDeProduto[]; erros: Record<string, string>;
}) {
  const geracao = ehDeGeracao(tipo);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoDeTexto id={`${prefixo}-nome`} rotulo={geracao ? 'Nome (opcional)' : 'Nome'} value={campos.nome} erro={erros.nome} onChange={(evento) => mudar({ nome: evento.target.value })}
          ajuda={geracao ? 'Sem ele, vale “fabricante modelo”.' : undefined} />
        <SelecaoDeCategoria id={`${prefixo}-categoria`} categorias={categorias} valor={campos.categoriaId} erro={erros.categoriaId} aoMudar={(categoriaId) => mudar({ categoriaId })} />
        <CampoDeTexto id={`${prefixo}-codigo`} rotulo="Código interno (opcional)" value={campos.codigo} erro={erros.codigo} onChange={(evento) => mudar({ codigo: evento.target.value })} />
        <CampoDeTexto id={`${prefixo}-preco`} rotulo="Preço de custo (R$)" inputMode="decimal" value={campos.preco} erro={erros.preco} onChange={(evento) => mudar({ preco: evento.target.value })} />
        {!geracao && (
          <>
            <CampoDeTexto id={`${prefixo}-unidade`} rotulo="Unidade" value={campos.unidade} erro={erros.unidade} maxLength={20} list={`${prefixo}-unidades`}
              onChange={(evento) => mudar({ unidade: evento.target.value })} ajuda="Como aparece no orçamento: un, m, rolo, kWp…" />
            <datalist id={`${prefixo}-unidades`}>{UNIDADES_COMUNS.map((unidade) => <option key={unidade} value={unidade} />)}</datalist>
            <CampoDeTexto id={`${prefixo}-multiplo`} rotulo="Múltiplo de venda (opcional)" inputMode="decimal" value={campos.multiploDeVenda} erro={erros.multiploDeVenda}
              onChange={(evento) => mudar({ multiploDeVenda: evento.target.value })} ajuda="Caixa com 100, rolo de 50 m: a quantidade do kit sobe para o múltiplo seguinte." />
            <div className="sm:col-span-2">
              <CaixaDeAceite id={`${prefixo}-fracionavel`} marcado={campos.fracionavel} erro={erros.fracionavel} aoMudar={(fracionavel) => mudar({ fracionavel })}>
                Fracionável: aceita quantidade com 2 casas, como metro de cabo ou kWp de mão de obra.
              </CaixaDeAceite>
            </div>
          </>
        )}
        <CampoDeTexto id={`${prefixo}-inmetro`} rotulo="Registro no INMETRO (opcional)" value={campos.registroInmetro} erro={erros.registroInmetro}
          onChange={(evento) => mudar({ registroInmetro: evento.target.value })} ajuda={geracao ? 'Recomendado para módulo e inversor.' : undefined} />
      </div>
      <EditorDeEspecificacoes prefixo={prefixo} lista={campos.especificacoes} aoMudar={(especificacoes) => mudar({ especificacoes })} erro={erroDasEspecificacoes(erros)} />
    </>
  );
}
