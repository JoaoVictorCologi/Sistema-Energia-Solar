// Orçamentos da área restrita. Só valida a entrada: regras e cálculo ficam nos services.
import type { Request, Response } from 'express';
import { Decimal } from 'decimal.js';
import { z } from 'zod';
import { usuarioDaSessao } from '../middlewares/autenticar.ts';
import { lerEntrada } from '../middlewares/validar.ts';
import {
  abrirProposta, adicionarAjuste, adicionarCondicao, alterarItemDoOrcamento, buscarPropostas, criarNovaVersao, descartarRascunho, duplicarProposta, editarRascunho,
  enviarProposta, gerarProposta, incluirItemNoOrcamento, mudarStatusDaProposta, removerAjuste, removerCondicao, removerItemDoOrcamento, voltarAoKit,
} from '../services/propostasService.ts';

const esquemaId = z.object({ id: z.coerce.number().int().positive() });
const esquemaIdDoItem = z.object({ id: z.coerce.number().int().positive(), itemId: z.coerce.number().int().positive() });
const id = z.number().int().positive();
// Até 2 casas; inteira ou não, conforme o produto (conferido no service).
const quantidade = z.number().positive().max(1_000_000).refine((valor) => /^\d+(\.\d{1,2})?$/.test(String(valor)), 'Use até 2 casas decimais.');
// Dinheiro chega como número no JSON e vira Decimal na hora; até 2 casas.
const preco = z.number().positive().max(1_000_000).refine((valor) => /^\d+(\.\d{1,2})?$/.test(String(valor)), 'Use até 2 casas decimais.');
const justificativa = z.string().trim().min(3, 'Explique o motivo.').max(500, 'Justificativa longa demais.');

// Só a escolha do kit (sem ele, o padrão): itens, quantidades, preço e premissas são calculados no backend.
export const esquemaNovaProposta = z.object({
  simulacao: z.uuid('Simulação inválida.'),
  kitId: id.optional(),
});

// Revisão do operador: as mesmas faixas aceitas nos parâmetros técnicos.
const esquemaRevisao = z.strictObject({
  performanceRatio: z.number().min(0.70, 'O PR fica entre 0,70 e 0,85.').max(0.85, 'O PR fica entre 0,70 e 0,85.').optional(),
  simultaneidade: z.number().min(0.10, 'A simultaneidade fica entre 0,10 e 0,70.').max(0.70, 'A simultaneidade fica entre 0,10 e 0,70.').optional(),
  telhado: z.strictObject({
    horasDeSol: z.enum(['diaTodo', 'de6a8', 'de4a6', 'menosDe4']).optional(),
    orientacao: z.enum(['norte', 'nordeste', 'noroeste', 'leste', 'oeste', 'sudeste', 'sudoeste', 'sul', 'plano']).optional(),
    inclinacao: z.enum(['plano', 'pouca', 'media', 'muita']).optional(),
  }).optional(),
});

export const esquemaEdicaoDoRascunho = z.object({
  kitId: id.optional(),
  revisao: esquemaRevisao.optional(),
  justificativa: justificativa.optional(),
  observacoes: z.string().trim().max(2_000, 'Observações longas demais.').nullable().optional(),
}).refine((edicao) => Object.keys(edicao).some((campo) => campo !== 'justificativa'), { message: 'Informe o que mudar.', path: ['corpo'] });

export const esquemaAjuste = z.object({
  tipo: z.enum(['desconto', 'acrescimo']),
  descricao: z.string().trim().min(3, 'Descreva o ajuste.').max(200, 'Descrição longa demais.'),
  modo: z.enum(['valor', 'percentual']),
  // Em reais, ou fração do preço calculado (0.05 = 5%).
  valor: z.number().positive('Informe um valor maior que zero.').max(1_000_000),
  justificativa: justificativa.optional(),
}).refine(({ modo, valor }) => modo === 'valor' || valor <= 1, { message: 'Percentual em fração: 0.05 para 5%.', path: ['valor'] });

export const esquemaCondicao = z.object({
  formaPagamentoId: z.number().int().positive(),
  // Sem entrada: a mínima da forma. Sem parcelas: o máximo da forma.
  entrada: preco.optional(),
  parcelas: z.number().int().min(1).max(600).optional(),
  carenciaDias: z.number().int().min(0).max(365).optional(),
});

export const esquemaTrocaNaCopia = z.object({ kitId: id.optional() });

export const esquemaItemDoOrcamento = z.object({ equipamentoId: id, quantidade });

export const esquemaMudancaDoItemDoOrcamento = z.object({ equipamentoId: id.optional(), quantidade: quantidade.optional() })
  .refine((mudanca) => Object.keys(mudanca).length > 0, { message: 'Informe a quantidade ou o produto.', path: ['corpo'] });
export const esquemaStatus = z.object({ status: z.enum(['enviada', 'aceita', 'recusada']) });

const esquemaListaDePropostas = z.object({
  // "vencida": enviada com a validade passada (no banco, o status segue "enviada").
  status: z.enum(['rascunho', 'enviada', 'aceita', 'recusada', 'vencida']).optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  porPagina: z.coerce.number().int().min(1).default(20).transform((quantidade) => Math.min(quantidade, 100)),
});

const decimal = (valor: number) => new Decimal(String(valor));

const usuarioDa = (resposta: Response) => usuarioDaSessao(resposta).id;

export async function criarProposta(requisicao: Request, resposta: Response): Promise<void> {
  resposta.status(201).json({ proposta: await gerarProposta(requisicao.body as z.infer<typeof esquemaNovaProposta>, usuarioDa(resposta)) });
}

export async function listarPropostasDoAdmin(requisicao: Request, resposta: Response): Promise<void> {
  resposta.json(await buscarPropostas(lerEntrada(esquemaListaDePropostas, requisicao.query)));
}

export async function obterProposta(requisicao: Request, resposta: Response): Promise<void> {
  resposta.json({ proposta: await abrirProposta(lerEntrada(esquemaId, requisicao.params).id) });
}

export async function editarProposta(requisicao: Request, resposta: Response): Promise<void> {
  const { id } = lerEntrada(esquemaId, requisicao.params);
  resposta.json({ proposta: await editarRascunho(id, requisicao.body as z.infer<typeof esquemaEdicaoDoRascunho>, usuarioDa(resposta)) });
}

export async function incluirAjuste(requisicao: Request, resposta: Response): Promise<void> {
  const { id } = lerEntrada(esquemaId, requisicao.params);
  const dados = requisicao.body as z.infer<typeof esquemaAjuste>;
  resposta.status(201).json({ proposta: await adicionarAjuste(id, { ...dados, valor: decimal(dados.valor) }, usuarioDa(resposta)) });
}

export async function excluirAjuste(requisicao: Request, resposta: Response): Promise<void> {
  const { id, itemId } = lerEntrada(esquemaIdDoItem, requisicao.params);
  resposta.json({ proposta: await removerAjuste(id, itemId, usuarioDa(resposta)) });
}

export async function incluirCondicao(requisicao: Request, resposta: Response): Promise<void> {
  const { id } = lerEntrada(esquemaId, requisicao.params);
  const { entrada, ...dados } = requisicao.body as z.infer<typeof esquemaCondicao>;
  resposta.status(201).json({ proposta: await adicionarCondicao(id, { ...dados, entrada: entrada === undefined ? undefined : decimal(entrada) }, usuarioDa(resposta)) });
}

export async function excluirCondicao(requisicao: Request, resposta: Response): Promise<void> {
  const { id, itemId } = lerEntrada(esquemaIdDoItem, requisicao.params);
  resposta.json({ proposta: await removerCondicao(id, itemId, usuarioDa(resposta)) });
}

export async function enviarOrcamento(requisicao: Request, resposta: Response): Promise<void> {
  const { id } = lerEntrada(esquemaId, requisicao.params);
  resposta.json({ proposta: await enviarProposta(id, usuarioDa(resposta)) });
}

export async function novaVersao(requisicao: Request, resposta: Response): Promise<void> {
  const { id } = lerEntrada(esquemaId, requisicao.params);
  resposta.status(201).json({ proposta: await criarNovaVersao(id, requisicao.body as z.infer<typeof esquemaTrocaNaCopia>, usuarioDa(resposta)) });
}

export async function duplicar(requisicao: Request, resposta: Response): Promise<void> {
  const { id } = lerEntrada(esquemaId, requisicao.params);
  resposta.status(201).json({ proposta: await duplicarProposta(id, requisicao.body as z.infer<typeof esquemaTrocaNaCopia>, usuarioDa(resposta)) });
}

export async function excluirRascunhoDaProposta(requisicao: Request, resposta: Response): Promise<void> {
  await descartarRascunho(lerEntrada(esquemaId, requisicao.params).id);
  resposta.status(204).end();
}

export async function alterarStatusDaProposta(requisicao: Request, resposta: Response): Promise<void> {
  const { id } = lerEntrada(esquemaId, requisicao.params);
  resposta.json({ proposta: await mudarStatusDaProposta(id, (requisicao.body as z.infer<typeof esquemaStatus>).status, usuarioDa(resposta)) });
}

export async function incluirItem(requisicao: Request, resposta: Response): Promise<void> {
  const { id: propostaId } = lerEntrada(esquemaId, requisicao.params);
  const dados = requisicao.body as z.infer<typeof esquemaItemDoOrcamento>;
  resposta.status(201).json({ proposta: await incluirItemNoOrcamento(propostaId, { equipamentoId: dados.equipamentoId, quantidade: decimal(dados.quantidade) }, usuarioDa(resposta)) });
}

export async function alterarItem(requisicao: Request, resposta: Response): Promise<void> {
  const { id: propostaId, itemId } = lerEntrada(esquemaIdDoItem, requisicao.params);
  const dados = requisicao.body as z.infer<typeof esquemaMudancaDoItemDoOrcamento>;
  const mudanca = { equipamentoId: dados.equipamentoId, quantidade: dados.quantidade === undefined ? undefined : decimal(dados.quantidade) };
  resposta.json({ proposta: await alterarItemDoOrcamento(propostaId, itemId, mudanca, usuarioDa(resposta)) });
}

export async function excluirItem(requisicao: Request, resposta: Response): Promise<void> {
  const { id: propostaId, itemId } = lerEntrada(esquemaIdDoItem, requisicao.params);
  resposta.json({ proposta: await removerItemDoOrcamento(propostaId, itemId, usuarioDa(resposta)) });
}

export async function refazerPeloKit(requisicao: Request, resposta: Response): Promise<void> {
  resposta.json({ proposta: await voltarAoKit(lerEntrada(esquemaId, requisicao.params).id, usuarioDa(resposta)) });
}
