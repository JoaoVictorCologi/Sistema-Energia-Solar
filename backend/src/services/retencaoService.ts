// Retenção de dados: o que não vai mais ser usado sai do banco. Simulação sem pedido de proposta não tem dono;
// passado o prazo escolhido pela gestão, ela é excluída.
import { contarSimulacoesSemPedido, excluirSimulacoesSemPedido } from '../repositories/simulacoesRepository.ts';

const DIA_MS = 24 * 60 * 60 * 1000;

function criadasAntesDe(diasSemPedido: number, agora: Date): Date {
  return new Date(agora.getTime() - diasSemPedido * DIA_MS);
}

// Prévia para a tela confirmar antes de excluir.
export async function preverLimpezaDeSimulacoes(diasSemPedido: number, agora = new Date()) {
  const limite = criadasAntesDe(diasSemPedido, agora);
  return { diasSemPedido, criadasAntesDe: limite, quantidade: await contarSimulacoesSemPedido(limite) };
}

export async function limparSimulacoesSemPedido(diasSemPedido: number, agora = new Date()) {
  const limite = criadasAntesDe(diasSemPedido, agora);
  return { diasSemPedido, criadasAntesDe: limite, excluidas: await excluirSimulacoesSemPedido(limite) };
}
