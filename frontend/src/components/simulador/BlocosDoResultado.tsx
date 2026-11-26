import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import type { AlertaDaSimulacao, OrigemDaPremissa, ResultadoCompleto, Simulacao } from '../../services/api.ts';
import { formatarAnos, formatarData, formatarNumero, formatarPercentual, formatarReais, formatarTarifa, rotuloDoMes } from '../../utils/formatar.ts';

// Peças comuns ao resultado público da simulação e às telas da equipe (detalhe da simulação e orçamento).

export const NOMES_DA_LIGACAO = { monofasico: 'monofásica', bifasico: 'bifásica', trifasico: 'trifásica' } as const;

// A resposta da API não repete o aumento previsto: ele é a diferença entre o consumo dos meses, que já o inclui, e o consumo informado.
// Serve apenas à exibição, para a tela não apresentar como atual um consumo que inclui o aumento pretendido.
export function aumentoPrevistoKwh({ pedido, primeiroAno }: Pick<Simulacao, 'pedido' | 'primeiroAno'>): number {
  const media = primeiroAno.reduce((soma, mes) => soma + mes.consumoKwh, 0) / primeiroAno.length;
  const aumento = Math.round(media - pedido.consumoMedioKwh);
  return aumento > 0 ? aumento : 0;
}

// Mostra todos os que chegam: a API já escolhe os alertas de cada público. O visitante recebe só os que interessam a ele,
// e a equipe recebe também os técnicos e os de dados de referência.
export function Alertas({ alertas, className = 'mt-8' }: { alertas: AlertaDaSimulacao[]; className?: string }) {
  if (alertas.length === 0) return null;
  return (
    <ul className={`${className} flex max-w-3xl flex-col gap-3`}>
      {alertas.map((alerta) => (
        <li key={alerta.codigo} className="flex items-start gap-3 rounded-md border border-brand-orange/50 bg-brand-orange/10 px-4 py-3 text-sm text-brand-ink">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <span><span className="sr-only">Atenção: </span>{alerta.mensagem}</span>
        </li>
      ))}
    </ul>
  );
}

export function Cartao({ rotulo, valor, children }: { rotulo: string; valor: string; children: ReactNode }) {
  return (
    <div className="rounded-md border border-border bg-white p-6 break-inside-avoid">
      <dt className="text-sm font-semibold text-muted-foreground">{rotulo}</dt>
      <dd className="mt-3 font-heading text-3xl font-medium tracking-tight text-brand-blue tabular-nums">{valor}</dd>
      <dd className="mt-2 text-sm leading-relaxed text-muted-foreground">{children}</dd>
    </div>
  );
}

// No orçamento, a lista pode ter mais de um modelo de módulo (potência null) e mais de um inversor (inversorKw é a soma).
export function descreverSistema({ numeroModulos, potenciaModuloW, inversorKw }: ResultadoCompleto['dimensionamento'], numeroDeInversores = 1): string {
  const modulos = potenciaModuloW === null ? `${numeroModulos} módulos` : `${numeroModulos} módulos de ${potenciaModuloW} W`;
  const kw = inversorKw === null ? '' : `${formatarNumero(inversorKw, Number.isInteger(inversorKw) ? 0 : 1)} kW`;
  const inversor = inversorKw === null ? 'sem inversor de referência compatível' : numeroDeInversores > 1 ? `${numeroDeInversores} inversores, somando ${kw}` : `inversor de ${kw}`;
  return `${modulos} e ${inversor}.`;
}

export const NOMES_DA_ORIGEM: Record<OrigemDaPremissa, string> = { informado: 'informado', estimado: 'estimado', revisado: 'revisado' };

// `origem`: indica se o dado foi informado pelo cliente, estimado ou revisado pela equipe.
function Linha({ termo, origem, children }: { termo: string; origem?: OrigemDaPremissa; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[1fr_auto] gap-4 py-3 print:py-1">
      <dt className="text-muted-foreground">
        {termo}
        {origem && <span className={'ml-2 text-xs font-semibold ' + (origem === 'estimado' ? 'text-muted-foreground' : 'text-brand-blue')}>({NOMES_DA_ORIGEM[origem]})</span>}
      </dt>
      <dd className="text-right font-medium text-brand-ink tabular-nums">{children}</dd>
    </div>
  );
}

// A ANEEL pode publicar a tarifa sem data de fim.
const descreverVigencia = ({ inicio, fim }: ResultadoCompleto['premissas']['vigenciaDaTarifa']) =>
  fim ? `${formatarData(inicio)} a ${formatarData(fim)}` : `Desde ${formatarData(inicio)}, sem data de fim publicada`;

export function ListaDePremissas({ premissas, indicadores }: Pick<ResultadoCompleto, 'premissas' | 'indicadores'>) {
  const { origem } = premissas;
  return (
    <dl className="divide-y divide-border border-y border-border text-sm">
      <Linha termo="Distribuidora">{premissas.distribuidora}</Linha>
      <Linha termo="Tarifa com impostos" origem={origem?.tributos}>{formatarTarifa(premissas.tarifaComImpostos)}/kWh</Linha>
      <Linha termo="Vigência da tarifa (ANEEL)">{descreverVigencia(premissas.vigenciaDaTarifa)}</Linha>
      <Linha termo="Regra da Lei 14.300">{premissas.regime === 'GD_I' ? 'GD I (sem cobrança de Fio B)' : 'GD II'}</Linha>
      <Linha termo="Fio B (ANEEL)">{formatarNumero(premissas.tarifaSemImpostos.fioB, 6)} R$/kWh</Linha>
      {premissas.tarifaSemImpostos.adicionalBandeira !== undefined && (
        <Linha termo="Bandeira tarifária (média de 12 meses)">{formatarNumero(premissas.tarifaSemImpostos.adicionalBandeira, 6)} R$/kWh</Linha>
      )}
      <Linha termo={origem?.tributos === 'informado' ? 'ICMS tirado da sua conta' : 'ICMS do estado'}>{formatarPercentual(premissas.tributos.icms)}</Linha>
      <Linha termo="Sol médio do município (INPE)">{formatarNumero(premissas.hspMedio, 2)} kWh/m² por dia</Linha>
      {premissas.telhado && <Linha termo="Aproveitamento do sol no telhado" origem={origem?.telhado}>{formatarPercentual(premissas.telhado.fator)}</Linha>}
      {/* O cliente não informa o aproveitamento: a marca só aparece quando a equipe o revisa no orçamento. */}
      <Linha termo="Aproveitamento do sistema" origem={origem?.performanceRatio === 'revisado' ? 'revisado' : undefined}>{formatarPercentual(premissas.performanceRatio)}</Linha>
      <Linha termo="Consumo no mesmo horário da geração" origem={origem?.simultaneidade}>{formatarPercentual(premissas.simultaneidade)}</Linha>
      {origem && <Linha termo="Consumo ao longo do ano" origem={origem.consumoMensal}>{origem.consumoMensal === 'informado' ? 'Mês a mês' : 'Média repetida'}</Linha>}
      <Linha termo="Consumo mínimo da ligação">{formatarNumero(premissas.consumoMinimoKwh)} kWh</Linha>
      <Linha termo="Reajuste anual da tarifa (IPCA)">{formatarPercentual(premissas.reajusteAnual)}</Linha>
      <Linha termo="Taxa de desconto (Selic)">{formatarPercentual(premissas.taxaDesconto)}</Linha>
      <Linha termo="Conexão prevista">{rotuloDoMes(premissas.inicio.ano, premissas.inicio.mes)}</Linha>
      <Linha termo="Retorno com desconto">{formatarAnos(indicadores.paybackDescontadoAnos)}</Linha>
      <Linha termo="Taxa interna de retorno">{indicadores.tir === null ? 'Não calculável' : `${formatarPercentual(indicadores.tir)} ao ano`}</Linha>
      <Linha termo="Valor presente líquido">{formatarReais(indicadores.vpl, true)}</Linha>
    </dl>
  );
}
