import { CircleCheck, CircleMinus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import {
  CADASTRO_VAZIO, CAMPOS_COMUNS, camposDoProduto, CamposComuns, conferirCamposComuns, ehDeGeracao, especificacoesPreenchidas, mudancasDoProduto, type CamposDoCadastro,
} from '../../components/admin/cadastro/CamposDoProduto.tsx';
import { Aviso, Cartao, classeDoBotaoSecundario, EstadoDaCarga, Titulo } from '../../components/admin/Pecas.tsx';
import { CampoDeSelecao, CampoDeTexto, GrupoDeOpcoes } from '../../components/formulario/Campos.tsx';
import { NOMES_DO_TIPO_DE_PRODUTO, precoPorUnidade } from '../../dados/cadastro.ts';
import { mensagemGeral, useAcao } from '../../hooks/useAcao.ts';
import { useCarregar } from '../../hooks/useCarregar.ts';
import { useTituloDaPagina } from '../../hooks/useTituloDaPagina.ts';
import {
  alterarProduto, buscarMercadologico, cadastrarProduto, ErroDaApi, listarProdutos, type CategoriaDoMercadologico, type NovoProduto, type Produto, type TipoDeProduto,
} from '../../services/api.ts';
import { formatarNumero, formatarPercentual } from '../../utils/formatar.ts';
import { categoriasDeProduto, type CategoriaDeProduto } from '../../utils/mercadologico.ts';
import { lerNumero, percentualParaFracao } from '../../utils/numeros.ts';

// Cadastro de produtos e serviços com preço de custo, usado nos kits e nos orçamentos. Na API, o produto se chama equipamento.
export function Produtos() {
  useTituloDaPagina('Produtos — Solar Gestão');
  const produtos = useCarregar(listarProdutos, 'produtos');
  const arvore = useCarregar(buscarMercadologico, 'mercadologico');
  const carregando = (produtos.carregando && !produtos.dados) || (arvore.carregando && !arvore.dados);

  return (
    <>
      <Titulo sobre="Preço de custo, usado nos kits e nos orçamentos">Produtos</Titulo>
      <div className="flex flex-col gap-8">
        <EstadoDaCarga carregando={carregando} erro={produtos.erro ?? arvore.erro} aoTentarDeNovo={() => { produtos.recarregar(); arvore.recarregar(); }} />
        {produtos.dados && arvore.dados && <Cadastro produtos={produtos.dados} arvore={arvore.dados} aoMudar={produtos.recarregar} />}
        <p className="text-sm text-muted-foreground">Preço novo vale para os próximos cálculos: os orçamentos já enviados guardam o preço do dia.</p>
      </div>
    </>
  );
}

function Cadastro({ produtos, arvore, aoMudar }: { produtos: Produto[]; arvore: CategoriaDoMercadologico[]; aoMudar: () => void }) {
  const categorias = categoriasDeProduto(arvore);
  const [filtros, setFiltros] = useSearchParams();
  const filtrados = filtrarProdutos(produtos, categorias, { tipo: filtros.get('tipo') ?? '', departamento: filtros.get('departamento') ?? '', busca: filtros.get('busca') ?? '' });
  const mudarFiltro = (nome: string, valor: string) => setFiltros((atual) => {
    const novos = new URLSearchParams(atual);
    if (valor) novos.set(nome, valor); else novos.delete(nome);
    return novos;
  }, { replace: true });

  return (
    <>
      <NovoProdutoDoCadastro categorias={categorias} aoCadastrar={aoMudar} />
      <section aria-labelledby="titulo-da-lista" className="flex flex-col gap-4">
        <h2 id="titulo-da-lista" className="font-heading text-lg font-medium text-brand-blue">Cadastrados ({filtrados.length} de {produtos.length})</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <CampoDeSelecao id="filtro-tipo" rotulo="Tipo" value={filtros.get('tipo') ?? ''} onChange={(evento) => mudarFiltro('tipo', evento.target.value)}>
            <option value="">Todos</option>
            {Object.entries(NOMES_DO_TIPO_DE_PRODUTO).map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
          </CampoDeSelecao>
          <CampoDeSelecao id="filtro-departamento" rotulo="Departamento" value={filtros.get('departamento') ?? ''} onChange={(evento) => mudarFiltro('departamento', evento.target.value)}>
            <option value="">Todos</option>
            {arvore.map((departamento) => <option key={departamento.id} value={departamento.id}>{departamento.nome}</option>)}
          </CampoDeSelecao>
          <CampoDeTexto id="filtro-busca" rotulo="Buscar" type="search" placeholder="Nome, código, fabricante ou modelo" value={filtros.get('busca') ?? ''}
            onChange={(evento) => mudarFiltro('busca', evento.target.value)} />
        </div>
        {filtrados.length === 0
          ? <p className="text-sm text-muted-foreground">Nenhum produto encontrado.</p>
          : <ul className="flex flex-col gap-3">{filtrados.map((produto) => <ItemDoProduto key={produto.id} inicial={produto} categorias={categorias} />)}</ul>}
      </section>
    </>
  );
}

function filtrarProdutos(produtos: Produto[], categorias: CategoriaDeProduto[], filtro: { tipo: string; departamento: string; busca: string }): Produto[] {
  const departamentoDe = new Map(categorias.map((categoria) => [categoria.id, String(categoria.departamentoId)]));
  const busca = filtro.busca.trim().toLocaleLowerCase('pt-BR');
  return produtos.filter((produto) => (!filtro.tipo || produto.tipo === filtro.tipo)
    && (!filtro.departamento || departamentoDe.get(produto.categoriaId) === filtro.departamento)
    && (!busca || [produto.nome, produto.codigo, produto.fabricante, produto.modelo].some((texto) => texto?.toLocaleLowerCase('pt-BR').includes(busca))));
}

// Fabricante, modelo e potência, que não mudam depois do cadastro.
function descreverEquipamento(produto: Produto): string | null {
  if (!ehDeGeracao(produto.tipo) || produto.potenciaW === null) return null;
  const potencia = produto.tipo === 'modulo' ? `${formatarNumero(produto.potenciaW)} W` : `${formatarNumero(produto.potenciaW / 1000, 1)} kW`;
  const degradacao = produto.degradacaoAnual === null ? '' : ` · perde ${formatarPercentual(produto.degradacaoAnual)} ao ano`;
  return `${produto.fabricante} ${produto.modelo} · ${potencia}${degradacao}`;
}

function ItemDoProduto({ inicial, categorias }: { inicial: Produto; categorias: CategoriaDeProduto[] }) {
  const [produto, setProduto] = useState(inicial);
  const caminho = categorias.find((categoria) => categoria.id === produto.categoriaId)?.caminho ?? 'Categoria não encontrada';
  const Icone = produto.ativo ? CircleCheck : CircleMinus;
  return (
    <li>
      <details className="rounded-md border border-border bg-white">
        <summary className="flex min-h-12 cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
          <span className="font-semibold text-brand-blue">{produto.nome}</span>
          {produto.codigo && <span className="text-muted-foreground">{produto.codigo}</span>}
          <span>{NOMES_DO_TIPO_DE_PRODUTO[produto.tipo]}</span>
          <span className="tabular-nums">{precoPorUnidade(produto.preco, produto.unidade)}</span>
          <span className={'inline-flex items-center gap-1 font-semibold ' + (produto.ativo ? 'text-green-800' : 'text-muted-foreground')}><Icone aria-hidden="true" className="size-4" /> {produto.ativo ? 'Ativo' : 'Inativo'}</span>
          <span className="w-full text-muted-foreground">{caminho}</span>
        </summary>
        <div className="flex flex-col gap-6 border-t border-border p-4">
          {descreverEquipamento(produto) && <p className="text-sm">{descreverEquipamento(produto)}. Fabricante, modelo e potência não mudam depois do cadastro.</p>}
          <EditarProduto key={JSON.stringify(produto)} produto={produto} categorias={categorias} aoSalvar={setProduto} />
          <AtivarProduto produto={produto} aoMudar={setProduto} />
        </div>
      </details>
    </li>
  );
}

function EditarProduto({ produto, categorias, aoSalvar }: { produto: Produto; categorias: CategoriaDeProduto[]; aoSalvar: (produto: Produto) => void }) {
  const [campos, setCampos] = useState(() => camposDoProduto(produto));
  const { executar, ocupado, erro, setErro } = useAcao();
  const mudancas = mudancasDoProduto(produto, campos);

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const pendentes = conferirCamposComuns(produto.tipo, campos);
    if (Object.keys(pendentes).length > 0) return setErro(errosDaTela(pendentes));
    const salvo = await executar(() => alterarProduto(produto.id, mudancas));
    if (salvo) aoSalvar(salvo);
  }

  return (
    <form onSubmit={salvar} noValidate className="flex flex-col gap-4">
      <CamposComuns prefixo={`produto-${produto.id}`} tipo={produto.tipo} campos={campos} mudar={(mudanca) => setCampos((atual) => ({ ...atual, ...mudanca }))}
        categorias={categorias} erros={erro?.campos ?? {}} />
      {mensagemGeral(erro, CAMPOS_COMUNS) && <Aviso>{mensagemGeral(erro, CAMPOS_COMUNS)}</Aviso>}
      <button type="submit" disabled={ocupado || Object.keys(mudancas).length === 0} className={classeDoBotaoSecundario + ' self-start'}>{ocupado ? 'Salvando…' : 'Salvar alterações'}</button>
    </form>
  );
}

// O produto inativo some das escolhas e dos kits novos. A API não deixa o kit padrão sem módulo ou inversor ativo.
function AtivarProduto({ produto, aoMudar }: { produto: Produto; aoMudar: (produto: Produto) => void }) {
  const { executar, ocupado, erro } = useAcao();
  async function alternar() {
    const salvo = await executar(() => alterarProduto(produto.id, { ativo: !produto.ativo }));
    if (salvo) aoMudar(salvo);
  }
  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={alternar} disabled={ocupado} className={classeDoBotaoSecundario + ' self-start'}>{produto.ativo ? 'Desativar' : 'Ativar'}</button>
      {mensagemGeral(erro) && <Aviso>{mensagemGeral(erro)}</Aviso>}
    </div>
  );
}

const EQUIPAMENTO_VAZIO = { fabricante: '', modelo: '', potencia: '', degradacao: '' };
const CAMPOS_DO_CADASTRO = [...CAMPOS_COMUNS, 'fabricante', 'modelo', 'potenciaW', 'degradacaoAnual'];

// Mesmo formato do erro da API, para aparecer nos mesmos campos.
const errosDaTela = (campos: Record<string, string>) => new ErroDaApi(400, 'ENTRADA_INVALIDA', 'Confira os campos.', campos);

function conferirNovoProduto(tipo: TipoDeProduto, equipamento: typeof EQUIPAMENTO_VAZIO, campos: CamposDoCadastro): Record<string, string> {
  if (!ehDeGeracao(tipo)) return conferirCamposComuns(tipo, campos);
  return {
    ...(!equipamento.fabricante.trim() && { fabricante: 'Informe o fabricante.' }),
    ...(!equipamento.modelo.trim() && { modelo: 'Informe o modelo.' }),
    ...(!equipamento.potencia.trim() && { potenciaW: 'Informe a potência.' }),
    ...conferirCamposComuns(tipo, campos),
  };
}

function montarNovoProduto(tipo: TipoDeProduto, equipamento: typeof EQUIPAMENTO_VAZIO, campos: CamposDoCadastro): NovoProduto {
  const especificacoes = especificacoesPreenchidas(campos.especificacoes);
  const opcional = (texto: string) => (texto.trim() ? texto.trim() : undefined);
  const comum = {
    tipo, categoriaId: Number(campos.categoriaId), preco: lerNumero(campos.preco), nome: opcional(campos.nome), codigo: opcional(campos.codigo),
    registroInmetro: opcional(campos.registroInmetro), ...(especificacoes.length > 0 && { especificacoes }),
  };
  if (!ehDeGeracao(tipo)) {
    return {
      ...comum, unidade: campos.unidade.trim(), fracionavel: campos.fracionavel,
      ...(campos.multiploDeVenda.trim() && { multiploDeVenda: lerNumero(campos.multiploDeVenda) }),
    };
  }
  // O inversor é informado em kW na tela e enviado em W, como o módulo.
  const potencia = lerNumero(equipamento.potencia);
  return {
    // Arredondados: a conta em ponto flutuante daria 4.599,999… W ou 0,005500…01.
    ...comum, fabricante: opcional(equipamento.fabricante), modelo: opcional(equipamento.modelo), potenciaW: tipo === 'modulo' ? potencia : Math.round(potencia * 1000),
    ...(tipo === 'modulo' && equipamento.degradacao.trim() && { degradacaoAnual: percentualParaFracao(lerNumero(equipamento.degradacao)) }),
  };
}

function NovoProdutoDoCadastro({ categorias, aoCadastrar }: { categorias: CategoriaDeProduto[]; aoCadastrar: () => void }) {
  const [tipo, setTipo] = useState<TipoDeProduto>('material');
  const [equipamento, setEquipamento] = useState(EQUIPAMENTO_VAZIO);
  const [campos, setCampos] = useState(CADASTRO_VAZIO);
  const { executar, ocupado, erro, setErro } = useAcao();

  async function cadastrar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const pendentes = conferirNovoProduto(tipo, equipamento, campos);
    if (Object.keys(pendentes).length > 0) return setErro(errosDaTela(pendentes));
    const salvo = await executar(() => cadastrarProduto(montarNovoProduto(tipo, equipamento, campos)));
    if (!salvo) return;
    setEquipamento(EQUIPAMENTO_VAZIO);
    setCampos(CADASTRO_VAZIO);
    aoCadastrar();
  }

  return (
    <Cartao>
      <h2 className="mb-5 font-heading text-lg font-medium text-brand-blue">Cadastrar produto</h2>
      <form onSubmit={cadastrar} noValidate className="flex flex-col gap-5">
        <GrupoDeOpcoes nome="tipo" legenda="Tipo" valor={tipo} aoMudar={setTipo}
          opcoes={Object.entries(NOMES_DO_TIPO_DE_PRODUTO).map(([valor, rotulo]) => ({ valor: valor as TipoDeProduto, rotulo }))} />
        {ehDeGeracao(tipo) && <CamposDoEquipamento tipo={tipo} valores={equipamento} mudar={(mudanca) => setEquipamento((atual) => ({ ...atual, ...mudanca }))} erros={erro?.campos ?? {}} />}
        <CamposComuns prefixo="novo" tipo={tipo} campos={campos} mudar={(mudanca) => setCampos((atual) => ({ ...atual, ...mudanca }))} categorias={categorias} erros={erro?.campos ?? {}} />
        {mensagemGeral(erro, CAMPOS_DO_CADASTRO) && <Aviso>{mensagemGeral(erro, CAMPOS_DO_CADASTRO)}</Aviso>}
        <button type="submit" disabled={ocupado} className={classeDoBotaoSecundario + ' self-start'}>{ocupado ? 'Salvando…' : 'Cadastrar'}</button>
      </form>
    </Cartao>
  );
}

function CamposDoEquipamento({ tipo, valores, mudar, erros }: {
  tipo: TipoDeProduto; valores: typeof EQUIPAMENTO_VAZIO; mudar: (mudanca: Partial<typeof EQUIPAMENTO_VAZIO>) => void; erros: Record<string, string>;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <CampoDeTexto id="novo-fabricante" rotulo="Fabricante" value={valores.fabricante} erro={erros.fabricante} onChange={(evento) => mudar({ fabricante: evento.target.value })} />
      <CampoDeTexto id="novo-modelo" rotulo="Modelo" value={valores.modelo} erro={erros.modelo} onChange={(evento) => mudar({ modelo: evento.target.value })} />
      <CampoDeTexto id="novo-potencia" rotulo={tipo === 'modulo' ? 'Potência (W)' : 'Potência (kW)'} inputMode="decimal" value={valores.potencia} erro={erros.potenciaW}
        onChange={(evento) => mudar({ potencia: evento.target.value })} ajuda={tipo === 'modulo' ? 'Entre 100 e 800 W.' : undefined} />
      {tipo === 'modulo' && (
        <CampoDeTexto id="novo-degradacao" rotulo="Degradação anual (%) — opcional" inputMode="decimal" placeholder="0,5" value={valores.degradacao} erro={erros.degradacaoAnual}
          onChange={(evento) => mudar({ degradacao: evento.target.value })} ajuda="Do datasheet, entre 0,2% e 1%. Sem ela, vale 0,5% ao ano." />
      )}
    </div>
  );
}
