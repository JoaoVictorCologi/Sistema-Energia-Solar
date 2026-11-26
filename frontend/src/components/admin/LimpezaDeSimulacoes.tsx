import { useState, type FormEvent } from 'react';
import { mensagemGeral, useAcao } from '../../hooks/useAcao.ts';
import { ErroDaApi, limparSimulacoesSemPedido, preverLimpezaDeSimulacoes, type LimpezaDeSimulacoes as Limpeza } from '../../services/api.ts';
import { formatarDiaDoInstante, formatarNumero } from '../../utils/formatar.ts';
import { lerNumero } from '../../utils/numeros.ts';
import { CampoDeTexto } from '../formulario/Campos.tsx';
import { Aviso, BotaoComConfirmacao, classeDoBotaoPerigoso, classeDoBotaoSecundario } from './Pecas.tsx';

const PRAZO_SUGERIDO = '90';

function conferirPrazo(texto: string): number | string {
  const dias = lerNumero(texto);
  return Number.isInteger(dias) && dias >= 30 && dias <= 3650 ? dias : 'Informe um prazo inteiro de 30 a 3.650 dias.';
}

function descreverPrevia({ quantidade, criadasAntesDe }: Limpeza & { quantidade: number }): string {
  const data = formatarDiaDoInstante(criadasAntesDe);
  if (quantidade === 0) return `Nenhuma simulação sem pedido foi criada antes de ${data}.`;
  return quantidade === 1
    ? `1 simulação criada antes de ${data} será excluída.`
    : `${formatarNumero(quantidade)} simulações criadas antes de ${data} serão excluídas.`;
}

// Retenção (LGPD): simulações sem pedido de proposta não têm dono e saem depois do prazo escolhido pela gestão.
// A prévia não apaga nada; a exclusão pede confirmação e não tem volta.
export function LimpezaDeSimulacoes({ aoLimpar }: { aoLimpar: () => void }) {
  const [prazo, setPrazo] = useState(PRAZO_SUGERIDO);
  const [previa, setPrevia] = useState<(Limpeza & { quantidade: number }) | null>(null);
  const [resultado, setResultado] = useState<string | null>(null);
  const { executar, ocupado, erro, setErro } = useAcao();

  function mudarPrazo(texto: string) {
    setPrazo(texto);
    setPrevia(null);
    setResultado(null);
  }

  async function prever(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dias = conferirPrazo(prazo);
    if (typeof dias === 'string') { setErro(new ErroDaApi(400, 'ENTRADA_INVALIDA', '', { diasSemPedido: dias })); return; }
    setResultado(null);
    const encontrada = await executar(() => preverLimpezaDeSimulacoes(dias));
    if (encontrada) setPrevia(encontrada);
  }

  async function limpar() {
    if (!previa) return;
    const feita = await executar(() => limparSimulacoesSemPedido(previa.diasSemPedido));
    if (!feita) return;
    setPrevia(null);
    setResultado(feita.excluidas === 1 ? '1 simulação excluída.' : `${formatarNumero(feita.excluidas)} simulações excluídas.`);
    aoLimpar();
  }

  return (
    <details className="mb-6 rounded-md border border-border bg-white">
      <summary className="min-h-12 cursor-pointer px-4 py-3 text-sm font-semibold text-brand-blue">Limpeza de simulações sem pedido</summary>
      <div className="flex flex-col gap-4 border-t border-border p-4">
        <p className="text-sm text-muted-foreground">Simulações com pedido de proposta nunca entram: elas só saem com a exclusão do cliente.</p>
        <form onSubmit={prever} noValidate className="flex flex-wrap items-end gap-4">
          <div className="w-full max-w-xs">
            <CampoDeTexto id="prazo-da-limpeza" rotulo="Excluir as que estão sem pedido há mais de (dias)" inputMode="numeric" value={prazo}
              erro={erro?.campos.diasSemPedido} ajuda="De 30 a 3.650 dias." onChange={(evento) => mudarPrazo(evento.target.value)} />
          </div>
          <button type="submit" disabled={ocupado} className={classeDoBotaoSecundario + ' mb-6'}>Ver quantas sairiam</button>
        </form>
        {previa && (
          <div className="flex flex-wrap items-center gap-4">
            <p role="status" className="text-sm font-semibold text-brand-ink">{descreverPrevia(previa)}</p>
            {previa.quantidade > 0 && (
              <BotaoComConfirmacao rotulo="Excluir" pergunta="Excluir de vez? Não há como desfazer." ocupado={ocupado} aoConfirmar={limpar} classe={classeDoBotaoPerigoso} />
            )}
          </div>
        )}
        {resultado && <p role="status" className="text-sm font-semibold text-green-800">{resultado}</p>}
        {mensagemGeral(erro, ['diasSemPedido']) && <Aviso>{mensagemGeral(erro, ['diasSemPedido'])}</Aviso>}
      </div>
    </details>
  );
}
