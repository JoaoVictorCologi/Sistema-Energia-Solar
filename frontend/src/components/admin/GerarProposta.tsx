import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { mensagemGeral, useAcao } from '../../hooks/useAcao.ts';
import { useCarregar } from '../../hooks/useCarregar.ts';
import { gerarProposta, listarKits } from '../../services/api.ts';
import { CampoDeSelecao } from '../formulario/Campos.tsx';
import { kitsDisponiveis, nomeDoKit } from './orcamento/kitsDoOrcamento.ts';
import { Aviso, classeDoBotaoSecundario, EstadoDaCarga } from './Pecas.tsx';

// Criação do orçamento: só a escolha do kit vai para a API (vazio vale o padrão). A lista, as quantidades, o preço e as
// premissas são calculados no backend. O orçamento nasce em rascunho, e o editor abre em seguida.
export function GerarProposta({ codigoDaSimulacao }: { codigoDaSimulacao: string }) {
  const navegar = useNavigate();
  const kits = useCarregar(listarKits, 'kits-do-orcamento');
  const [kitId, setKitId] = useState('');
  const { executar, ocupado, erro } = useAcao();

  async function gerar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const proposta = await executar(() => gerarProposta({ simulacao: codigoDaSimulacao, ...(kitId && { kitId: Number(kitId) }) }));
    if (proposta) navegar(`/admin/propostas/${proposta.id}`);
  }

  if (kits.carregando || kits.erro) return <EstadoDaCarga carregando={kits.carregando} erro={kits.erro} aoTentarDeNovo={kits.recarregar} />;
  return (
    <form onSubmit={gerar} noValidate className="flex flex-col gap-4">
      <CampoDeSelecao id={`kit-${codigoDaSimulacao}`} rotulo="Kit" value={kitId} erro={erro?.campos.kitId} onChange={(evento) => setKitId(evento.target.value)}
        ajuda="A lista nasce do kit, nas quantidades do sistema dimensionado. No rascunho, dá para mudar quantidades e trocar, retirar ou incluir itens.">
        {kitsDisponiveis(kits.dados ?? []).map((kit) => <option key={kit.id} value={kit.padrao ? '' : kit.id}>{nomeDoKit(kit)}</option>)}
      </CampoDeSelecao>
      {mensagemGeral(erro, ['kitId']) && <Aviso>{mensagemGeral(erro, ['kitId'])}</Aviso>}
      <p className="text-sm text-muted-foreground">O preço sai do cadastro de produtos e da configuração comercial, calculado no servidor. O orçamento abre em rascunho para você revisar antes de enviar.</p>
      <button type="submit" disabled={ocupado} className={classeDoBotaoSecundario + ' self-start'}>{ocupado ? 'Criando…' : 'Criar orçamento'}</button>
    </form>
  );
}
