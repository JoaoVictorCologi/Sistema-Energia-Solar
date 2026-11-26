// Direitos do titular dos dados (LGPD, art. 18): acesso em formato estruturado e eliminação.
import { ErroHttp } from '../middlewares/erros.ts';
import { excluirCliente } from '../repositories/clientesRepository.ts';
import { listarPropostasDoCliente, type PropostaGravada } from '../repositories/propostasRepository.ts';
import { buscarCadastroDoCliente } from './adminService.ts';

// O que o orçamento gravado traz e interessa ao titular. Orçamentos anteriores à lista de itens guardam só
// o módulo e o inversor em equipamentos.
interface OrcamentoGravado {
  cliente?: Record<string, unknown>;
  itens?: ItemGravado[];
  equipamentos?: { modulo?: EquipamentoGravado; inversor?: EquipamentoGravado };
  condicoes?: CondicaoGravada[];
}

interface ItemGravado {
  nome: string;
  departamento: string;
  unidade: string;
  quantidade: number;
}

interface EquipamentoGravado {
  fabricante: string;
  modelo: string;
  potenciaW: number;
  quantidade: number;
}

interface CondicaoGravada {
  nome: string;
  tipo: string;
  parcelas: number;
  carenciaDias: number;
  taxaMensal: number;
  entrada: number;
  valorParcela: number;
  valorTotal: number;
}

// Os itens com a quantidade, sem o preço unitário, que é custo.
function itensParaOTitular(orcamento: OrcamentoGravado) {
  if (orcamento.itens) return orcamento.itens.map(({ nome, departamento, unidade, quantidade }) => ({ nome, departamento, unidade, quantidade }));
  return [orcamento.equipamentos?.modulo, orcamento.equipamentos?.inversor].filter((equipamento) => equipamento !== undefined)
    .map(({ fabricante, modelo, quantidade }) => ({ nome: `${fabricante} ${modelo}`, departamento: null, unidade: 'un', quantidade }));
}

// O que foi oferecido ao titular, em todas as versões. A composição do preço (custo de cada item e margem) é
// segredo comercial e fica de fora, como a LGPD permite (art. 19, II).
function propostaParaOTitular({ id, versao, status, investimento, validaAte, observacoes, criadoEm, snapshot }: PropostaGravada) {
  const orcamento = (snapshot ?? {}) as OrcamentoGravado;
  return {
    id, versao, status, investimento: investimento.toNumber(), validaAte, criadoEm, observacoes,
    // Cópia do cadastro feita na data do orçamento.
    dadosDoCliente: orcamento.cliente ?? null,
    itens: itensParaOTitular(orcamento),
    condicoes: (orcamento.condicoes ?? []).map(({ nome, tipo, parcelas, carenciaDias, taxaMensal, entrada, valorParcela, valorTotal }) => ({
      nome, tipo, parcelas, carenciaDias, taxaMensal, entrada, valorParcela, valorTotal,
    })),
  };
}

export async function exportarDadosDoCliente(id: number, agora = new Date()) {
  const cadastro = await buscarCadastroDoCliente(id);
  const propostas = await listarPropostasDoCliente(id);
  return { exportadoEm: agora.toISOString(), ...cadastro, propostas: propostas.map(propostaParaOTitular) };
}

// Exclui o cliente com as simulações e os orçamentos dele. Não há como desfazer.
export async function excluirDadosDoCliente(id: number): Promise<void> {
  if (!(await excluirCliente(id))) throw new ErroHttp(404, 'CLIENTE_NAO_ENCONTRADO', 'Cliente não encontrado.');
}
