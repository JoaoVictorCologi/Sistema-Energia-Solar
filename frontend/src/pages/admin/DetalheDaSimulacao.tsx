import { Link, useParams } from 'react-router';
import { Cartao as Bloco, classeDaLinha, classeDoCabecalho, EstadoDaCarga, Tabela, Titulo } from '../../components/admin/Pecas.tsx';
import { RespostasDoCliente } from '../../components/admin/RespostasDoCliente.tsx';
import { Alertas, Cartao, descreverSistema, ListaDePremissas, NOMES_DA_LIGACAO } from '../../components/simulador/BlocosDoResultado.tsx';
import { ExplicacaoDaBandeira } from '../../components/simulador/ExplicacaoDaBandeira.tsx';
import { ExplicacaoDoFioB } from '../../components/simulador/ExplicacaoDoFioB.tsx';
import { GraficoConsumoGeracao, TabelaMesAMes } from '../../components/simulador/GraficoConsumoGeracao.tsx';
import { GraficoDoRetorno, TabelaAnoAAno } from '../../components/simulador/GraficoDoRetorno.tsx';
import { useCarregar } from '../../hooks/useCarregar.ts';
import { useTituloDaPagina } from '../../hooks/useTituloDaPagina.ts';
import { descreverQuantidade } from '../../dados/cadastro.ts';
import { buscarSimulacao, type ComposicaoDoInvestimento, type SimulacaoCompleta } from '../../services/api.ts';
import { formatarAnos, formatarDataEHora, formatarNumero, formatarPercentual, formatarReais } from '../../utils/formatar.ts';

const classeDoTitulo = 'mb-4 font-heading text-xl font-medium text-brand-blue';

// O cálculo como foi gravado, com premissas, tarifas, indicadores financeiros e todos os alertas. O visitante viu só o resumo.
export function DetalheDaSimulacao() {
  const { codigo = '' } = useParams();
  const { dados, erro, carregando, recarregar } = useCarregar(() => buscarSimulacao(codigo), codigo);
  useTituloDaPagina(`Simulação ${codigo.slice(0, 8)} — Solar Gestão`);

  return (
    <>
      <Link to="/admin/simulacoes" className="site-link mb-2">← Simulações</Link>
      <EstadoDaCarga carregando={carregando && !dados} erro={erro} aoTentarDeNovo={recarregar} />
      {dados && <Simulacao simulacao={dados} />}
    </>
  );
}

function Simulacao({ simulacao }: { simulacao: SimulacaoCompleta }) {
  const { local, pedido, premissas, cliente } = simulacao;
  const acoes = cliente
    ? <Link to={`/admin/clientes/${cliente.id}`} className="site-link">Cliente: {cliente.nome}</Link>
    : <p className="text-sm text-muted-foreground">Sem pedido de proposta</p>;
  return (
    <>
      <Titulo sobre={`Simulação ${simulacao.codigo.slice(0, 8)} · ${formatarDataEHora(simulacao.criadaEm)}`} acoes={acoes}>
        {local.cidade} / {local.uf} · {premissas.distribuidora}
      </Titulo>
      <p className="-mt-4 text-sm text-muted-foreground">
        {formatarNumero(pedido.consumoMedioKwh)} kWh por mês, ligação {NOMES_DA_LIGACAO[pedido.tipoLigacao]}, subgrupo {pedido.subgrupo}.
      </p>
      <Alertas alertas={simulacao.alertas} />
      <div className="mt-8 flex flex-col gap-10">
        <NumerosPrincipais simulacao={simulacao} />
        {simulacao.composicaoDoInvestimento && <ComposicaoDoKit composicao={simulacao.composicaoDoInvestimento} />}
        <Bloco>
          <h2 className="font-heading text-lg font-medium text-brand-blue">Respostas do cliente</h2>
          <RespostasDoCliente respostas={simulacao.respostas} />
        </Bloco>
        <section>
          <h2 className={classeDoTitulo}>Premissas e indicadores</h2>
          <ListaDePremissas premissas={premissas} indicadores={simulacao.indicadores} />
        </section>
        {simulacao.fioB !== undefined && (
          <section>
            <h2 className={classeDoTitulo}>Fio B</h2>
            <ExplicacaoDoFioB fioB={simulacao.fioB} />
          </section>
        )}
        {/* Sem histórico de bandeiras, vem null e o alerta da simulação avisa. */}
        {simulacao.bandeira && (
          <section>
            <h2 className={classeDoTitulo}>Bandeira tarifária</h2>
            <ExplicacaoDaBandeira bandeira={simulacao.bandeira} />
          </section>
        )}
        <section>
          <h2 className={classeDoTitulo}>Consumo × geração no primeiro ano</h2>
          <GraficoConsumoGeracao meses={simulacao.primeiroAno} pedido={pedido} />
          <TabelaMesAMes meses={simulacao.primeiroAno} />
        </section>
        <section>
          <h2 className={classeDoTitulo}>Retorno em 25 anos</h2>
          <GraficoDoRetorno anos={simulacao.resumoAnual} />
          <TabelaAnoAAno anos={simulacao.resumoAnual} />
        </section>
      </div>
    </>
  );
}

function NumerosPrincipais({ simulacao }: { simulacao: SimulacaoCompleta }) {
  const { dimensionamento, indicadores, investimentoEstimado, coberturaAlcancada } = simulacao;
  return (
    <section aria-label="Números principais">
      <dl className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Cartao rotulo="Sistema" valor={`${formatarNumero(dimensionamento.kwpInstalado, 2)} kWp`}>{descreverSistema(dimensionamento)}</Cartao>
        <Cartao rotulo="Investimento estimado" valor={formatarReais(investimentoEstimado.valor, true)}>
          {simulacao.composicaoDoInvestimento ? 'Pelo kit padrão, com a margem.' : 'Pelo custo de referência por kWp, de antes do kit padrão.'}
        </Cartao>
        <Cartao rotulo="Economia por mês" valor={formatarReais(indicadores.economiaMensalMedia)}>
          Média do primeiro ano. {formatarReais(indicadores.economiaTotal, true)} em 25 anos.
        </Cartao>
        <Cartao rotulo="Retorno do investimento" valor={formatarAnos(indicadores.paybackSimplesAnos)}>Retorno simples, sem desconto.</Cartao>
      </dl>
      {coberturaAlcancada !== undefined && coberturaAlcancada < 1 && (
        <p className="mt-4 text-sm text-muted-foreground">O sistema cobre {formatarPercentual(coberturaAlcancada)} do consumo considerado.</p>
      )}
    </section>
  );
}

// O visitante vê só o total; aqui aparece cada item do kit padrão, na quantidade do sistema dimensionado.
function ComposicaoDoKit({ composicao }: { composicao: ComposicaoDoInvestimento }) {
  return (
    <section>
      <h2 className={classeDoTitulo}>Composição do investimento</h2>
      <p className="mb-4 text-sm text-muted-foreground">Kit “{composicao.kit}”, com os preços de custo do dia da simulação.</p>
      <Tabela legenda="Itens do kit padrão usados no investimento estimado">
        <thead className={classeDoCabecalho}>
          <tr><th scope="col">Item</th><th scope="col" className="text-right">Quantidade</th><th scope="col" className="text-right">Preço unitário</th><th scope="col" className="text-right">Valor</th></tr>
        </thead>
        <tbody className="tabular-nums">
          {composicao.itens.map((item) => (
            <tr key={item.equipamentoId} className={classeDaLinha}>
              <td>{item.nome}</td>
              <td className="text-right whitespace-nowrap">{descreverQuantidade(item.quantidade, item.unidade)}</td>
              <td className="text-right">{formatarReais(item.precoUnitario)}</td>
              <td className="text-right">{formatarReais(item.valor)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="tabular-nums [&_td]:py-2 [&_td]:pr-4 [&_th]:py-2 [&_th]:pr-4 [&_th]:text-left [&_th]:font-medium">
          <tr><th scope="row" colSpan={3}>Custo do kit</th><td className="text-right">{formatarReais(composicao.subtotal)}</td></tr>
          <tr><th scope="row" colSpan={3}>Margem</th><td className="text-right">{formatarPercentual(composicao.margem)}</td></tr>
          <tr className="font-semibold text-brand-ink"><th scope="row" colSpan={3}>Investimento estimado</th><td className="text-right">{formatarReais(composicao.investimento)}</td></tr>
        </tfoot>
      </Tabela>
    </section>
  );
}
