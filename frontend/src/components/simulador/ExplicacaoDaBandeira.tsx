import type { Bandeira, NomeDaBandeira } from '../../services/api.ts';
import { formatarReais, formatarTarifa, rotuloDoMes } from '../../utils/formatar.ts';
import { lerMes } from '../../utils/meses.ts';

// Cores oficiais das bandeiras, as mesmas da conta de luz. O nome de cada mês vai junto, então a cor só reforça.
const BANDEIRAS: Record<NomeDaBandeira, { nome: string; cor: string }> = {
  verde: { nome: 'Verde', cor: '#3B9A4C' },
  amarela: { nome: 'Amarela', cor: '#E9B824' },
  vermelha_p1: { nome: 'Vermelha patamar 1', cor: '#D9483B' },
  vermelha_p2: { nome: 'Vermelha patamar 2', cor: '#9E1F1F' },
  escassez_hidrica: { nome: 'Escassez hídrica', cor: '#4A1A1A' },
};

const ORDEM = Object.keys(BANDEIRAS) as NomeDaBandeira[];

// Quantos meses de cada bandeira, da mais barata para a mais cara.
function contarMeses(meses: Bandeira['ultimosMeses']) {
  return ORDEM.map((nome) => ({ nome, quantidade: meses.filter((mes) => mes.nome === nome).length })).filter(({ quantidade }) => quantidade > 0);
}

function Amostra({ nome }: { nome: NomeDaBandeira }) {
  // print-color-adjust mantém a cor na impressão do orçamento.
  return <span aria-hidden="true" className="inline-block size-3 shrink-0 rounded-[3px] ring-1 ring-black/10 [print-color-adjust:exact]" style={{ backgroundColor: BANDEIRAS[nome].cor }} />;
}

// A bandeira mês a mês, no detalhe da simulação e no orçamento. O resultado público a resume numa frase.
export function ExplicacaoDaBandeira({ bandeira }: { bandeira: Bandeira }) {
  return (
    <div className="flex flex-col gap-4 text-sm leading-relaxed text-muted-foreground">
      <p>
        A bandeira tarifária é um adicional por kWh que a ANEEL aciona quando gerar energia fica mais caro, como nos meses de pouca chuva.
        Ela muda todo mês, então a simulação usa a média dos últimos 12 meses em todos os anos.
      </p>
      <ol aria-label="Bandeira de cada mês" className="grid grid-cols-6 gap-x-1.5 gap-y-3">
        {bandeira.ultimosMeses.map(({ mes, nome }) => {
          const { ano, mes: numero } = lerMes(mes);
          return (
            <li key={mes} className="text-center text-xs tabular-nums">
              <span aria-hidden="true" className="block h-3 rounded-[4px] ring-1 ring-black/10 [print-color-adjust:exact]" style={{ backgroundColor: BANDEIRAS[nome].cor }} />
              <span className="mt-1 block">{rotuloDoMes(ano, numero)}</span>
              <span className="sr-only">: {BANDEIRAS[nome].nome}</span>
            </li>
          );
        })}
      </ol>
      <ul aria-label="Meses de cada bandeira" className="flex flex-wrap gap-x-5 gap-y-2 text-brand-ink">
        {contarMeses(bandeira.ultimosMeses).map(({ nome, quantidade }) => (
          <li key={nome} className="flex items-center gap-2">
            <Amostra nome={nome} /> {BANDEIRAS[nome].nome}: {quantidade} {quantidade === 1 ? 'mês' : 'meses'}
          </li>
        ))}
      </ul>
      {bandeira.adicionalMedioPorKwh === 0 ? (
        <p>Nos últimos 12 meses só houve bandeira verde, que não soma nada à conta.</p>
      ) : (
        <p>
          A média é de {formatarTarifa(bandeira.adicionalMedioPorKwh)} por kWh, já com impostos: na conta sem solar, soma cerca de{' '}
          <strong className="font-semibold text-brand-ink">{formatarReais(bandeira.mediaMensalSemSolar)} por mês</strong>. Com solar, ela pesa só na
          energia que ainda vem da rede.
        </p>
      )}
    </div>
  );
}
