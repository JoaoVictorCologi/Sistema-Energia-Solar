import type { FioB } from '../../services/api.ts';
import { formatarPercentual, formatarReais, formatarTarifa } from '../../utils/formatar.ts';

// O Fio B em linguagem do cliente, no resultado da simulação e no orçamento.
// null só chega de cálculos gravados pela regra antiga (GD I): hoje, o sistema simulado entra sempre na regra atual.
export function ExplicacaoDoFioB({ fioB }: { fioB: FioB | null }) {
  if (fioB === null) {
    return (
      <p className="text-sm leading-relaxed text-muted-foreground">
        Este cálculo seguiu a regra antiga da Lei 14.300 (GD I), sem cobrança de Fio B.
      </p>
    );
  }
  const anos = [{ ano: fioB.ano, percentual: fioB.percentual }, ...fioB.proximosAnos];
  return (
    <div className="flex flex-col gap-4 text-sm leading-relaxed text-muted-foreground">
      <p>
        Pela Lei 14.300, quem gera a própria energia paga uma parte do uso da rede da distribuidora, o Fio B, sobre a energia compensada:
        a que o sistema manda para a rede e volta para a casa quando o sol não dá conta. O percentual sobe a cada ano até 2028; de 2029 em diante,
        a regra ainda será definida pela ANEEL, e o cálculo usa 100%, o cenário mais cauteloso. A economia calculada já desconta essa cobrança.
      </p>
      <p>
        Em {fioB.ano}, ano previsto para a ligação, a cobrança é de {formatarPercentual(fioB.percentual)} do Fio B
        {fioB.proximosAnos.length > 0 ? ' e aumenta nos anos seguintes:' : '.'}
      </p>
      <ol aria-label="Percentual do Fio B cobrado em cada ano" className="flex flex-wrap gap-2">
        {anos.map(({ ano, percentual }, posicao) => (
          <li key={ano} className={'rounded-sm border bg-white px-3 py-2 tabular-nums ' + (posicao === 0 ? 'border-brand-blue font-semibold text-brand-blue' : 'border-border text-brand-ink')}>
            {ano}: {formatarPercentual(percentual)}
          </li>
        ))}
      </ol>
      {/* Os valores da região só existem quando a ANEEL publicou o Fio B da tarifa vigente. */}
      {fioB.valorPublicado && fioB.cobrancaPorKwhCompensado !== null && fioB.mediaMensalNoPrimeiroAno !== null && (
        <p>
          Com a tarifa da {fioB.distribuidora}, no primeiro ano isso dá em média {formatarTarifa(fioB.cobrancaPorKwhCompensado)} por kWh compensado, já com impostos
          {/* Zero: a conta fica no custo de disponibilidade o ano todo, e nesses meses a distribuidora cobra só o mínimo. */}
          {fioB.mediaMensalNoPrimeiroAno === 0
            ? <>. Mas a sua conta fica na taxa mínima da ligação o ano todo, e o Fio B não aparece nela: a distribuidora cobra só o mínimo.</>
            : <>: em média <strong className="font-semibold text-brand-ink">{formatarReais(fioB.mediaMensalNoPrimeiroAno)} por mês</strong> na conta do primeiro ano.</>}
        </p>
      )}
    </div>
  );
}
