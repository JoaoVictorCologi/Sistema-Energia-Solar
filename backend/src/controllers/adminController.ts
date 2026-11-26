// Consultas da área restrita: painel, clientes e simulações.
import type { Request, Response } from 'express';
import { z } from 'zod';
import { lerEntrada } from '../middlewares/validar.ts';
import { buscarClientes, buscarSimulacoes, detalharCliente, detalharSimulacao, montarPainel } from '../services/adminService.ts';
import { limparSimulacoesSemPedido, preverLimpezaDeSimulacoes } from '../services/retencaoService.ts';
import { excluirDadosDoCliente, exportarDadosDoCliente } from '../services/titularService.ts';

const POR_PAGINA_MAXIMO = 100;

const esquemaLista = z.object({
  busca: z.string().trim().max(120).optional().transform((busca) => busca || undefined),
  pagina: z.coerce.number().int().min(1).default(1),
  // Pedido acima do máximo não é erro: vem limitado a 100.
  porPagina: z.coerce.number().int().min(1).default(20).transform((quantidade) => Math.min(quantidade, POR_PAGINA_MAXIMO)),
});

const esquemaId = z.object({ id: z.coerce.number().int().positive() });

// A partir de 30 dias: quem simulou há pouco ainda pode voltar e pedir a proposta.
const MENSAGEM_DO_PRAZO = 'Use de 30 a 3.650 dias.';
const esquemaPrevisaoDaLimpeza = z.object({ diasSemPedido: z.coerce.number().int().min(30, MENSAGEM_DO_PRAZO).max(3650, MENSAGEM_DO_PRAZO) });
export const esquemaLimpezaDeSimulacoes = z.object({ diasSemPedido: z.number().int().min(30, MENSAGEM_DO_PRAZO).max(3650, MENSAGEM_DO_PRAZO) });

const esquemaListaDeSimulacoes = z.object({
  de: z.iso.date().optional(),
  ate: z.iso.date().optional(),
  cidade: z.string().trim().max(100).optional().transform((cidade) => cidade || undefined),
  // Com ou sem pedido de proposta.
  comPedido: z.enum(['true', 'false']).optional().transform((valor) => (valor === undefined ? undefined : valor === 'true')),
  pagina: z.coerce.number().int().min(1).default(1),
  porPagina: z.coerce.number().int().min(1).default(20).transform((quantidade) => Math.min(quantidade, POR_PAGINA_MAXIMO)),
});

export async function obterPainel(_requisicao: Request, resposta: Response): Promise<void> {
  resposta.json({ painel: await montarPainel() });
}

export async function listarClientesDoAdmin(requisicao: Request, resposta: Response): Promise<void> {
  resposta.json(await buscarClientes(lerEntrada(esquemaLista, requisicao.query)));
}

export async function obterCliente(requisicao: Request, resposta: Response): Promise<void> {
  const { id } = lerEntrada(esquemaId, requisicao.params);
  resposta.json(await detalharCliente(id));
}

// Vem como arquivo para o navegador baixar e entregar ao titular.
export async function baixarDadosDoCliente(requisicao: Request, resposta: Response): Promise<void> {
  const { id } = lerEntrada(esquemaId, requisicao.params);
  const dados = await exportarDadosDoCliente(id);
  resposta.attachment(`dados-do-cliente-${id}.json`);
  resposta.json(dados);
}

export async function obterSimulacao(requisicao: Request, resposta: Response): Promise<void> {
  const { codigo } = lerEntrada(z.object({ codigo: z.uuid('Simulação inválida.') }), requisicao.params);
  resposta.json(await detalharSimulacao(codigo));
}

export async function preverLimpezaDoAdmin(requisicao: Request, resposta: Response): Promise<void> {
  const { diasSemPedido } = lerEntrada(esquemaPrevisaoDaLimpeza, requisicao.query);
  resposta.json(await preverLimpezaDeSimulacoes(diasSemPedido));
}

export async function limparSimulacoesDoAdmin(requisicao: Request, resposta: Response): Promise<void> {
  const { diasSemPedido } = requisicao.body as z.infer<typeof esquemaLimpezaDeSimulacoes>;
  resposta.json(await limparSimulacoesSemPedido(diasSemPedido));
}

export async function excluirClienteDoAdmin(requisicao: Request, resposta: Response): Promise<void> {
  const { id } = lerEntrada(esquemaId, requisicao.params);
  await excluirDadosDoCliente(id);
  resposta.status(204).end();
}

export async function listarSimulacoesDoAdmin(requisicao: Request, resposta: Response): Promise<void> {
  resposta.json(await buscarSimulacoes(lerEntrada(esquemaListaDeSimulacoes, requisicao.query)));
}
