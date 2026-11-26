import { ArrowDown, ListChecks } from 'lucide-react';
import { Link, Navigate, useLocation } from 'react-router';
import { Alertas, aumentoPrevistoKwh, Cartao, NOMES_DA_LIGACAO } from '../../components/simulador/BlocosDoResultado.tsx';
import { ExplicacaoDoFioB } from '../../components/simulador/ExplicacaoDoFioB.tsx';
import { GraficoConsumoGeracao, TabelaMesAMes } from '../../components/simulador/GraficoConsumoGeracao.tsx';
import { GraficoDoRetorno, TabelaAnoAAno } from '../../components/simulador/GraficoDoRetorno.tsx';
import { PedidoDeProposta } from '../../components/simulador/PedidoDeProposta.tsx';
import { faltamDadosDaCasa, type DadosDaSimulacao, type EstadoDoResultado } from '../../components/simulador/dadosDaSimulacao.ts';
import { LinkParaSecao } from '../../components/LinkParaSecao.tsx';
import { useTituloDaPagina } from '../../hooks/useTituloDaPagina.ts';
import type { Bandeira, MesDoPrimeiroAno, Simulacao } from '../../services/api.ts';
import { formatarAnos, formatarNumero, formatarPercentual, formatarReais } from '../../utils/formatar.ts';

// A simulação chega pelo estado da navegação, vinda do formulário. Sem ela (link direto), a tela volta ao formulário.
export function ResultadoSimulacao() {
  const estado = useLocation().state as EstadoDoResultado | null;
  const simulacao = estado?.simulacao;
  useTituloDaPagina('Resultado da simulação — Don Energy');
  if (!estado || !simulacao) return <Navigate to="/simulador" replace />;
  // Resultado guardado no histórico por uma versão anterior do site (sem o Fio B, ou com o Fio B nulo da regra antiga):
  // o formulário volta com as respostas, para simular de novo.
  if (!('fioB' in simulacao) || !simulacao.fioB) return <Navigate to="/simulador" replace state={{ dados: estado.dados } satisfies EstadoDoResultado} />;

  return (
    <>
      <DestaqueDaEconomia simulacao={simulacao} />
      <AvisoDeSimulacao estado={estado} />
      <NumerosPrincipais simulacao={simulacao} />
      <SecaoDoRetorno simulacao={simulacao} />

      <section aria-labelledby="titulo-do-grafico" className="site-section">
        <div className="site-shell">
          <p className="site-eyebrow">Primeiro ano</p>
          <h2 id="titulo-do-grafico" className="site-title">Consumo × geração, mês a mês.</h2>
          <div className="mt-10"><GraficoConsumoGeracao meses={simulacao.primeiroAno} pedido={simulacao.pedido} /></div>
          <TabelaMesAMes meses={simulacao.primeiroAno} />
        </div>
      </section>

      <section className="site-section bg-brand-soft">
        <div className="site-shell grid items-start gap-10 lg:grid-cols-2 lg:gap-16">
          <FioBDaRegiao simulacao={simulacao} />
          <div id="proposta" tabIndex={-1} className="scroll-mt-[calc(var(--header-height)+1rem)] outline-none">
            <PedidoDeProposta codigoDaSimulacao={simulacao.codigo} local={simulacao.local} />
          </div>
        </div>
      </section>

      <div className="site-shell flex flex-wrap gap-x-8 py-7">
        <Link to="/simulador" className="site-link">Fazer outra simulação</Link>
        <Link to="/metodologia" className="site-link">Como o cálculo é feito <span aria-hidden="true">↗</span></Link>
      </div>
    </>
  );
}

// Apenas exibição: média das contas mensais já calculadas pelo backend, para comparar a conta sem e com solar.
function compararContas(meses: MesDoPrimeiroAno[]) {
  const media = (valores: number[]) => valores.reduce((soma, valor) => soma + valor, 0) / Math.max(valores.length, 1);
  const hoje = media(meses.map((mes) => mes.faturaSemSolar));
  const comSolar = media(meses.map((mes) => mes.faturaComSolar));
  return { hoje, comSolar, reducao: hoje > 0 ? 1 - comSolar / hoje : 0 };
}

// Primeira dobra: a economia por mês é a informação principal para o visitante e recebe o maior destaque.
function DestaqueDaEconomia({ simulacao }: { simulacao: Simulacao }) {
  const { local, pedido, dimensionamento, indicadores } = simulacao;
  const aumento = aumentoPrevistoKwh(simulacao);
  return (
    <section className="bg-brand-deep text-white">
      <div className="site-shell grid items-center gap-12 pt-14 pb-16 md:pt-20 lg:grid-cols-[1.25fr_1fr] lg:gap-16">
        <div>
          <p className="mb-6 text-xs font-semibold tracking-[0.13em] text-white/85 uppercase">
            Sua simulação · {local.cidade} / {local.uf}{local.distribuidora && ` · ${local.distribuidora}`}
          </p>
          <h1 className="font-heading font-medium">
            <span className="block text-xl leading-snug text-balance text-white/90 sm:text-2xl">Com energia solar, você pode economizar cerca de</span>
            <span className="mt-3 block text-[clamp(3.5rem,11vw,6.5rem)] leading-none tracking-[-0.045em] text-brand-orange">
              {formatarReais(indicadores.economiaMensalMedia, true)}
              <span className="ml-2 text-2xl tracking-normal text-white sm:text-3xl">por mês</span>
            </span>
          </h1>
          <p className="mt-7 max-w-xl leading-relaxed text-white/90">
            São <strong className="font-semibold text-white">{formatarReais(indicadores.economiaPrimeiroAno, true)} no primeiro ano</strong> e{' '}
            <strong className="font-semibold text-white">{formatarReais(indicadores.economiaTotal, true)} em 25 anos</strong>, com um sistema de{' '}
            {formatarNumero(dimensionamento.kwpInstalado, 2)} kWp para o seu consumo de {formatarNumero(pedido.consumoMedioKwh)} kWh por mês
            {aumento > 0 && <> mais {formatarNumero(aumento)} kWh de aumento previsto</>} (ligação {NOMES_DA_LIGACAO[pedido.tipoLigacao]}).
            {aumento > 0 && ' A economia compara as contas já com esse aumento.'}
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-x-8 gap-y-4">
            <LinkParaSecao alvo="proposta" className="site-button">Quero minha proposta sem compromisso</LinkParaSecao>
            <LinkParaSecao alvo="numeros" className="inline-flex min-h-12 items-center gap-2 text-sm font-medium underline underline-offset-8">
              Ver os números <ArrowDown aria-hidden="true" className="size-4" />
            </LinkParaSecao>
          </div>
        </div>
        <ComparacaoDaConta meses={simulacao.primeiroAno} aumento={aumento} bandeira={simulacao.bandeira} />
      </div>
    </section>
  );
}

// Para o visitante, a bandeira cabe numa frase junto das contas; o mês a mês fica no detalhe da equipe e no orçamento.
// Sem histórico de bandeiras, ou só com bandeira verde, não há o que dizer.
function textoDaBandeira(bandeira?: Bandeira | null): string {
  if (!bandeira || bandeira.mediaMensalSemSolar <= 0) return '';
  return ` As contas já consideram a bandeira tarifária média dos últimos 12 meses: cerca de ${formatarReais(bandeira.mediaMensalSemSolar)} por mês na conta sem solar.`;
}

// Duas barras na mesma escala: a conta sem solar e a conta com solar.
function ComparacaoDaConta({ meses, aumento, bandeira }: { meses: MesDoPrimeiroAno[]; aumento: number; bandeira?: Bandeira | null }) {
  const { hoje, comSolar, reducao } = compararContas(meses);
  const larguraComSolar = hoje > 0 ? Math.max((comSolar / hoje) * 100, 2) : 0;
  return (
    <div className="rounded-md bg-white p-6 text-brand-ink sm:p-8">
      <h2 className="text-sm font-semibold text-muted-foreground">Sua conta de luz, em média por mês</h2>
      <dl className="mt-6 flex flex-col gap-5">
        <div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-sm">{aumento > 0 ? 'Sem solar, com o aumento previsto' : 'Hoje'}</dt>
            <dd className="font-heading text-2xl font-medium">{formatarReais(hoje, true)}</dd>
          </div>
          <div aria-hidden="true" className="mt-2 h-3 rounded-[4px] bg-[#9AA3B5]" />
        </div>
        <div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-sm">Com energia solar</dt>
            <dd className="font-heading text-2xl font-medium text-brand-blue">{formatarReais(comSolar, true)}</dd>
          </div>
          <div aria-hidden="true" className="mt-2 h-3 rounded-[4px] bg-brand-blue" style={{ width: `${larguraComSolar}%` }} />
        </div>
      </dl>
      <p className="mt-7 border-t border-border pt-5 font-heading text-xl font-medium text-brand-blue">
        Uma conta {formatarPercentual(Math.round(reducao * 100) / 100)} menor.
      </p>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
        Com solar, a conta não zera: fica o Fio B da Lei 14.300 sobre a energia compensada, e ela nunca fica abaixo da taxa mínima da ligação. Média do primeiro ano.
        {textoDaBandeira(bandeira)}
        {aumento > 0 && ` As duas contas já incluem os ${formatarNumero(aumento)} kWh por mês de aumento: a sua conta de hoje é menor.`}
      </p>
    </div>
  );
}

// Abaixo de 100% quando a área do telhado ou o limite de ampliação restringem o sistema; o alerta da simulação indica o motivo.
function Cobertura({ fracao }: { fracao: number }) {
  if (fracao >= 1) return null;
  return <p className="mt-5 text-sm text-muted-foreground">Com as suas respostas, o sistema cobre {formatarPercentual(fracao)} do consumo considerado.</p>;
}

function textoDaPrecisao(dados?: DadosDaSimulacao): string {
  if (!dados) return 'Este resultado é uma simulação.';
  return faltamDadosDaCasa(dados)
    ? 'Quanto menos informações sobre a casa, menor a precisão da simulação.'
    : 'Mesmo com todas as respostas, este resultado é uma simulação.';
}

// Toda simulação é uma estimativa: o valor exato vem no orçamento sem compromisso, depois da avaliação do local.
function AvisoDeSimulacao({ estado }: { estado: EstadoDoResultado }) {
  return (
    <section aria-labelledby="titulo-do-aviso" className="site-shell pt-8">
      <div className="flex flex-col gap-5 rounded-md border border-brand-blue/30 bg-white p-6 sm:p-8 md:flex-row md:items-center md:justify-between">
        <div className="max-w-2xl">
          <h2 id="titulo-do-aviso" className="font-heading text-xl font-medium text-brand-blue">Uma simulação, não um orçamento</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {textoDaPrecisao(estado.dados)} Para um valor exato, peça um orçamento sem compromisso: nossos especialistas avaliam o seu local.
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-start gap-2">
          <LinkParaSecao alvo="proposta" className="site-button">Pedir orçamento sem compromisso</LinkParaSecao>
          {estado.dados && (
            <Link to="/simulador" state={estado} className="site-link">
              <ListChecks aria-hidden="true" className="size-4" /> Revisar minhas respostas
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

function NumerosPrincipais({ simulacao }: { simulacao: Simulacao }) {
  const { dimensionamento, indicadores, investimentoEstimado } = simulacao;
  return (
    <section id="numeros" tabIndex={-1} aria-label="Números principais" className="site-shell scroll-mt-[calc(var(--header-height)+1rem)] pt-12 outline-none">
      <Alertas alertas={simulacao.alertas} />
      <dl className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <Cartao rotulo="Sistema indicado" valor={`${formatarNumero(dimensionamento.kwpInstalado, 2)} kWp`}>
          {dimensionamento.numeroModulos} módulos solares. Modelo e inversor definidos no orçamento.
        </Cartao>
        <Cartao rotulo="Investimento estimado" valor={formatarReais(investimentoEstimado.valor, true)}>
          {/* Sem parcela de financiamento aqui: prazo longo e juros multiplicam o total e assustam mais do que informam. */}
          <strong className="font-semibold text-brand-ink">Valor final e condições de pagamento no orçamento,</strong> depois da avaliação do local.
        </Cartao>
        <Cartao rotulo="Retorno do investimento" valor={formatarAnos(indicadores.paybackSimplesAnos)}>
          Depois disso, a economia na conta fica com você.
        </Cartao>
        <Cartao rotulo="Economia em 25 anos" valor={formatarReais(indicadores.economiaTotal, true)}>
          Com o reajuste anual da tarifa e a perda natural de rendimento dos módulos.
        </Cartao>
      </dl>
      <Cobertura fracao={simulacao.coberturaAlcancada} />
    </section>
  );
}

function SecaoDoRetorno({ simulacao }: { simulacao: Simulacao }) {
  const { paybackSimplesAnos } = simulacao.indicadores;
  const ultimoAno = simulacao.resumoAnual.at(-1);
  return (
    <section aria-labelledby="titulo-do-retorno" className="site-section pb-0">
      <div className="site-shell">
        <p className="site-eyebrow">25 anos</p>
        <h2 id="titulo-do-retorno" className="site-title">
          {paybackSimplesAnos === null
            ? 'O investimento não se paga em 25 anos.'
            : `O sistema se paga em ${formatarAnos(paybackSimplesAnos)}. O resto é economia.`}
        </h2>
        {ultimoAno && (
          <p className="mt-5 max-w-2xl leading-relaxed text-muted-foreground">
            Saldo ao fim de 25 anos, já descontado o investimento:{' '}
            <strong className="font-semibold text-brand-ink">{formatarReais(ultimoAno.fluxoAcumulado, true)}</strong>.
          </p>
        )}
        <div className="mt-10"><GraficoDoRetorno anos={simulacao.resumoAnual} /></div>
        <TabelaAnoAAno anos={simulacao.resumoAnual} />
      </div>
    </section>
  );
}

// Ocupa o lugar das premissas técnicas, que ficam para a equipe: o Fio B é o que mais pesa na conta de quem gera.
function FioBDaRegiao({ simulacao }: { simulacao: Simulacao }) {
  return (
    <div>
      <p className="site-eyebrow">Lei 14.300</p>
      <h2 className="site-title">O Fio B na sua conta.</h2>
      <div className="mt-5"><ExplicacaoDoFioB fioB={simulacao.fioB} /></div>
      <p className="mt-6 text-xs text-muted-foreground">Simulação {simulacao.codigo.slice(0, 8)}.</p>
    </div>
  );
}
