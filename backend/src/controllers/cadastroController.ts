// Cadastro de produtos, mercadológico e kits da área restrita. Só valida a entrada: as regras ficam nos services.
import type { Request, Response } from 'express';
import { Decimal } from 'decimal.js';
import { z } from 'zod';
import { lerEntrada } from '../middlewares/validar.ts';
import { alterarEquipamento, cadastrarEquipamento, consultarCatalogo } from '../services/equipamentosService.ts';
import { alterarItem, alterarKit, consultarKits, criarKit, detalharKit, incluirItem, removerItem } from '../services/kitsService.ts';
import { alterarCategoria, consultarMercadologico, criarCategoria } from '../services/mercadologicoService.ts';

const esquemaId = z.object({ id: z.coerce.number().int().positive() });
const esquemaIdDoItem = z.object({ id: z.coerce.number().int().positive(), itemId: z.coerce.number().int().positive() });
const id = z.number().int().positive();
const texto = (maximo: number) => z.string().trim().min(1).max(maximo);
// Dinheiro chega como número no JSON e vira Decimal na hora; até 2 casas.
const preco = z.number().positive().max(1_000_000).refine((valor) => /^\d+(\.\d{1,2})?$/.test(String(valor)), 'Use até 2 casas decimais.');
const tipo = z.enum(['modulo', 'inversor', 'material', 'servico', 'mao_de_obra']);
const unidade = texto(20);
const especificacoes = z.array(z.strictObject({ nome: texto(60), valor: texto(120) })).max(20);
const base = z.enum(['por_projeto', 'por_modulo', 'por_kwp', 'por_inversor']);
const fator = z.number().positive().max(10_000);
const algumCampo = (objeto: object) => Object.keys(objeto).length > 0;

const decimal = (valor: number) => new Decimal(String(valor));
const decimalOuNulo = (valor: number | null | undefined) => (valor === undefined ? undefined : valor === null ? null : decimal(valor));

const ehDeGeracao = (valor: string) => valor === 'modulo' || valor === 'inversor';

// Módulo e inversor entram no dimensionamento: fabricante, modelo e potência obrigatórios, em quantidade inteira.
// Material, serviço e mão de obra precisam de nome e não têm potência. A unidade é livre (un, m, rolo, kWp…).
export const esquemaNovoEquipamento = z.object({
  tipo,
  categoriaId: id,
  nome: texto(150).optional(),
  codigo: texto(40).optional(),
  fabricante: texto(80).optional(),
  modelo: texto(120).optional(),
  unidade: unidade.optional(),
  fracionavel: z.boolean().optional(),
  multiploDeVenda: z.number().positive().max(100_000).optional(),
  potenciaW: z.number().positive().max(1_000_000).optional(),
  degradacaoAnual: z.number().min(0.002).max(0.01).optional(),
  registroInmetro: texto(40).optional(),
  especificacoes: especificacoes.optional(),
  preco,
}).superRefine((dados, contexto) => {
  const problema = (caminho: string, message: string) => contexto.addIssue({ code: 'custom', path: [caminho], message });
  if (ehDeGeracao(dados.tipo)) {
    if (!dados.fabricante) problema('fabricante', 'Informe o fabricante.');
    if (!dados.modelo) problema('modelo', 'Informe o modelo.');
    if (dados.potenciaW === undefined) problema('potenciaW', 'Informe a potência.');
    if (dados.fracionavel) problema('fracionavel', 'Módulo e inversor vão em quantidade inteira.');
    if (dados.multiploDeVenda !== undefined) problema('multiploDeVenda', 'Módulo e inversor seguem a quantidade do dimensionamento.');
  } else {
    if (!dados.nome) problema('nome', 'Informe o nome.');
    if (dados.potenciaW !== undefined) problema('potenciaW', 'Só módulo e inversor têm potência.');
  }
  if (dados.tipo === 'modulo' && dados.potenciaW !== undefined && (dados.potenciaW < 100 || dados.potenciaW > 800)) problema('potenciaW', 'Módulo precisa ter entre 100 e 800 W.');
  if (dados.tipo !== 'modulo' && dados.degradacaoAnual !== undefined) problema('degradacaoAnual', 'Só módulo tem degradação anual.');
});

export const esquemaMudancaDeEquipamento = z.object({
  nome: texto(150).optional(),
  codigo: texto(40).nullable().optional(),
  categoriaId: id.optional(),
  unidade: unidade.optional(),
  fracionavel: z.boolean().optional(),
  multiploDeVenda: z.number().positive().max(100_000).nullable().optional(),
  registroInmetro: texto(40).nullable().optional(),
  especificacoes: especificacoes.optional(),
  preco: preco.optional(),
  ativo: z.boolean().optional(),
}).refine(algumCampo, { message: 'Informe ao menos um campo.', path: ['corpo'] });

export const esquemaNovaCategoria = z.object({ nome: texto(80), paiId: id.optional() });

export const esquemaMudancaDeCategoria = z.object({ nome: texto(80).optional(), ativa: z.boolean().optional() })
  .refine(algumCampo, { message: 'Informe o nome ou se está ativa.', path: ['corpo'] });

export const esquemaNovoKit = z.object({ nome: texto(80), descricao: texto(300).optional() });

// Padrão só se liga: o kit deixa de ser padrão quando outro é marcado.
export const esquemaMudancaDeKit = z.object({
  nome: texto(80).optional(), descricao: texto(300).nullable().optional(), ativo: z.boolean().optional(), padrao: z.literal(true).optional(),
}).refine(algumCampo, { message: 'Informe ao menos um campo.', path: ['corpo'] });

export const esquemaItemDoKit = z.object({ equipamentoId: id, base: base.optional(), fator: fator.optional() });

export const esquemaMudancaDoItemDoKit = z.object({ base: base.optional(), fator: fator.optional() })
  .refine(algumCampo, { message: 'Informe a base ou o fator.', path: ['corpo'] });

export async function listarEquipamentosDoAdmin(requisicao: Request, resposta: Response): Promise<void> {
  const filtro = lerEntrada(z.object({ tipo: tipo.optional(), categoriaId: z.coerce.number().int().positive().optional() }), requisicao.query);
  resposta.json({ equipamentos: await consultarCatalogo(filtro) });
}

// Sem nome, módulo e inversor ficam com fabricante e modelo.
export async function criarEquipamento(requisicao: Request, resposta: Response): Promise<void> {
  const dados = requisicao.body as z.infer<typeof esquemaNovoEquipamento>;
  const equipamento = await cadastrarEquipamento({
    tipo: dados.tipo, categoriaId: dados.categoriaId, codigo: dados.codigo ?? null, nome: dados.nome ?? `${dados.fabricante} ${dados.modelo}`,
    fabricante: dados.fabricante ?? null, modelo: dados.modelo ?? null, unidade: dados.unidade ?? 'un', fracionavel: dados.fracionavel ?? false,
    multiploDeVenda: decimalOuNulo(dados.multiploDeVenda) ?? null, potenciaW: decimalOuNulo(dados.potenciaW) ?? null,
    degradacaoAnual: decimalOuNulo(dados.degradacaoAnual) ?? null, registroInmetro: dados.registroInmetro ?? null,
    especificacoes: dados.especificacoes ?? [], preco: decimal(dados.preco),
  });
  resposta.status(201).json({ equipamento });
}

export async function alterarEquipamentoDoAdmin(requisicao: Request, resposta: Response): Promise<void> {
  const { id: equipamentoId } = lerEntrada(esquemaId, requisicao.params);
  const { multiploDeVenda, preco: novoPreco, ...mudanca } = requisicao.body as z.infer<typeof esquemaMudancaDeEquipamento>;
  const equipamento = await alterarEquipamento(equipamentoId, {
    ...mudanca, multiploDeVenda: decimalOuNulo(multiploDeVenda), preco: novoPreco === undefined ? undefined : decimal(novoPreco),
  });
  resposta.json({ equipamento });
}

export async function obterMercadologico(_requisicao: Request, resposta: Response): Promise<void> {
  resposta.json({ categorias: await consultarMercadologico() });
}

export async function criarCategoriaDoAdmin(requisicao: Request, resposta: Response): Promise<void> {
  resposta.status(201).json({ categoria: await criarCategoria(requisicao.body as z.infer<typeof esquemaNovaCategoria>) });
}

export async function alterarCategoriaDoAdmin(requisicao: Request, resposta: Response): Promise<void> {
  const { id: categoriaId } = lerEntrada(esquemaId, requisicao.params);
  resposta.json({ categoria: await alterarCategoria(categoriaId, requisicao.body as z.infer<typeof esquemaMudancaDeCategoria>) });
}

export async function listarKitsDoAdmin(_requisicao: Request, resposta: Response): Promise<void> {
  resposta.json({ kits: await consultarKits() });
}

export async function obterKit(requisicao: Request, resposta: Response): Promise<void> {
  resposta.json({ kit: await detalharKit(lerEntrada(esquemaId, requisicao.params).id) });
}

export async function criarKitDoAdmin(requisicao: Request, resposta: Response): Promise<void> {
  resposta.status(201).json({ kit: await criarKit(requisicao.body as z.infer<typeof esquemaNovoKit>) });
}

export async function alterarKitDoAdmin(requisicao: Request, resposta: Response): Promise<void> {
  const { id: kitId } = lerEntrada(esquemaId, requisicao.params);
  resposta.json({ kit: await alterarKit(kitId, requisicao.body as z.infer<typeof esquemaMudancaDeKit>) });
}

export async function incluirItemNoKit(requisicao: Request, resposta: Response): Promise<void> {
  const { id: kitId } = lerEntrada(esquemaId, requisicao.params);
  const { equipamentoId, base: baseDoItem, fator: fatorDoItem } = requisicao.body as z.infer<typeof esquemaItemDoKit>;
  resposta.status(201).json({ kit: await incluirItem(kitId, { equipamentoId, base: baseDoItem, fator: decimalOuNulo(fatorDoItem) ?? undefined }) });
}

export async function alterarItemDoKit(requisicao: Request, resposta: Response): Promise<void> {
  const { id: kitId, itemId } = lerEntrada(esquemaIdDoItem, requisicao.params);
  const { base: baseDoItem, fator: fatorDoItem } = requisicao.body as z.infer<typeof esquemaMudancaDoItemDoKit>;
  resposta.json({ kit: await alterarItem(kitId, itemId, { base: baseDoItem, fator: decimalOuNulo(fatorDoItem) ?? undefined }) });
}

export async function removerItemDoKit(requisicao: Request, resposta: Response): Promise<void> {
  const { id: kitId, itemId } = lerEntrada(esquemaIdDoItem, requisicao.params);
  resposta.json({ kit: await removerItem(kitId, itemId) });
}
