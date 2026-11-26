// Dados fictícios de demonstração: clientes com simulação e propostas em situações diferentes, orçadas pelo kit padrão.
import { Decimal } from 'decimal.js';
import { apagarDadosDeDemonstracao } from '../repositories/demonstracaoRepository.ts';
import { pedirProposta } from './clientesService.ts';
import { consultarFormas } from './configuracoesService.ts';
import { adicionarAjuste, adicionarCondicao, enviarProposta, gerarProposta, mudarStatusDaProposta } from './propostasService.ts';
import { simularEconomia, type TipoLigacao } from './simulacaoService.ts';

export const DOMINIO_DA_DEMONSTRACAO = 'demo.exemplo.com';

// CEPs reais da região (conferidos no ViaCEP); pessoas fictícias.
const CLIENTES: { nome: string; cep: string; tipoLigacao: TipoLigacao; consumo: number; proposta?: 'rascunho' | 'enviada' | 'aceita' | 'recusada' }[] = [
  { nome: 'Ana Souza', cep: '13730250', tipoLigacao: 'monofasico', consumo: 180, proposta: 'aceita' },
  { nome: 'Bruno Lima', cep: '13720071', tipoLigacao: 'bifasico', consumo: 320, proposta: 'enviada' },
  { nome: 'Carla Mendes', cep: '13026099', tipoLigacao: 'trifasico', consumo: 650, proposta: 'recusada' },
  { nome: 'Diego Rocha', cep: '13730250', tipoLigacao: 'bifasico', consumo: 420, proposta: 'enviada' },
  { nome: 'Elisa Prado', cep: '13720071', tipoLigacao: 'monofasico', consumo: 150 },
  { nome: 'Fábio Nunes', cep: '13026099', tipoLigacao: 'trifasico', consumo: 900, proposta: 'aceita' },
  { nome: 'Gabriela Reis', cep: '13730250', tipoLigacao: 'bifasico', consumo: 280 },
  { nome: 'Heitor Alves', cep: '13026099', tipoLigacao: 'monofasico', consumo: 230, proposta: 'rascunho' },
];

function emailDe(nome: string): string {
  return `${nome.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, '.')}@${DOMINIO_DA_DEMONSTRACAO}`;
}

// Usa os mesmos services da API, para a demonstração seguir as regras reais.
export async function criarDadosDeDemonstracao(): Promise<{ clientes: number; propostas: number }> {
  await apagarDadosDeDemonstracao(DOMINIO_DA_DEMONSTRACAO);
  const avista = (await consultarFormas(true)).find((forma) => forma.tipo === 'avista');
  if (!avista) throw new Error('Ative uma forma de pagamento à vista no painel antes de criar a demonstração.');
  let propostas = 0;
  for (const [indice, cliente] of CLIENTES.entries()) {
    const simulacao = await simularEconomia({ cep: cliente.cep, tipoLigacao: cliente.tipoLigacao, subgrupo: 'B1', consumoMedioKwh: new Decimal(cliente.consumo) });
    await pedirProposta({ codigoDaSimulacao: simulacao.codigo, nome: cliente.nome, email: emailDe(cliente.nome), telefone: `1999000000${indice}` });
    if (!cliente.proposta) continue;
    const proposta = await gerarProposta({ simulacao: simulacao.codigo });
    if (cliente.proposta === 'rascunho') {
      propostas++;
      continue;
    }
    if (cliente.proposta === 'aceita') {
      await adicionarAjuste(proposta.id, { tipo: 'desconto', descricao: 'Desconto de fechamento', modo: 'percentual', valor: new Decimal('0.05') }, null);
    }
    await adicionarCondicao(proposta.id, { formaPagamentoId: avista.id }, null);
    await enviarProposta(proposta.id, null);
    if (cliente.proposta !== 'enviada') await mudarStatusDaProposta(proposta.id, cliente.proposta, null);
    propostas++;
  }
  return { clientes: CLIENTES.length, propostas };
}
