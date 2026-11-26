// Dados de usuário: o que a equipe cadastra e muda (clientes, simulações, orçamentos, cadastro de produtos, kits,
// configuração comercial e usuários). Os dados de raiz (municípios, irradiação, distribuidoras, tarifas, bandeiras,
// indicadores, cache de CEP e o registro das importações) vêm das fontes externas e nunca saem num reset.
// Os valores iniciais abaixo são os mesmos que as migrations deixam num banco novo; o teste no banco real confere.
import type { Knex } from 'knex';
import { db } from '../database/conexao.ts';

export const TABELAS_DE_DADOS_DE_USUARIO = [
  'proposta_evento', 'proposta_condicao', 'proposta_ajuste', 'proposta_item', 'proposta', 'simulacao', 'cliente',
  'kit_item', 'kit', 'equipamento', 'categoria_produto', 'configuracao_comercial', 'forma_pagamento', 'usuario',
];

const MERCADOLOGICO: [string, [string, string[]][]][] = [
  ['Geração', [['Módulos fotovoltaicos', []]]],
  ['Conversão', [['Inversores', []], ['Microinversores', []], ['Otimizadores', []]]],
  ['Estrutura e fixação', [
    ['Estruturas por telhado', ['Cerâmica', 'Fibrocimento', 'Metálico', 'Laje', 'Solo']],
    ['Kits de estrutura', []], ['Trilhos e perfis', []], ['Grampos e emendas', []], ['Parafusos e fixadores', []], ['Vedação', []],
  ]],
  ['Elétrica CC', [['Cabos solares', []], ['Conectores', []], ['Proteção CC', []], ['Kits elétricos', []]]],
  ['Elétrica CA', [['Cabos CA', []], ['Disjuntores', []], ['DPS', []], ['Quadros', []]]],
  ['Aterramento', [['Hastes e conexões', []]]],
  ['Infraestrutura', [['Eletrodutos e eletrocalhas', []], ['Caixas e acessórios', []]]],
  ['Monitoramento', [['Dataloggers e Wi-Fi', []]]],
  ['Serviços', [['Projeto e homologação', []], ['Mão de obra', []], ['Visita técnica', []], ['Frete', []]]],
];

const POTENCIAS_DOS_INVERSORES_KW = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 50, 75];

// Kit padrão genérico: sem marca e com preços ilustrativos, calibrados para perto de R$ 4.000 por kWp com 20% de margem.
const KIT_GENERICO = [
  { codigo: 'GEN-MOD-550', nome: 'Módulo fotovoltaico 550 W (genérico)', tipo: 'modulo', categoria: 'Módulos fotovoltaicos', unidade: 'un', fracionavel: false, preco: '650.00', potenciaW: '550', base: 'dimensionamento' },
  ...POTENCIAS_DOS_INVERSORES_KW.map((kw) => ({
    codigo: `GEN-INV-${kw}`, nome: `Inversor ${kw} kW (genérico)`, tipo: 'inversor', categoria: 'Inversores', unidade: 'un', fracionavel: false,
    preco: (1200 + 600 * kw).toFixed(2), potenciaW: String(kw * 1000), base: 'dimensionamento',
  })),
  { codigo: 'GEN-EST', nome: 'Estrutura de fixação por módulo (genérica)', tipo: 'material', categoria: 'Kits de estrutura', unidade: 'un', fracionavel: false, preco: '120.00', base: 'por_modulo' },
  { codigo: 'GEN-ELE', nome: 'Cabos, conectores e proteções por kWp (genérico)', tipo: 'material', categoria: 'Kits elétricos', unidade: 'kWp', fracionavel: true, preco: '200.00', base: 'por_kwp' },
  { codigo: 'GEN-MO', nome: 'Mão de obra de instalação por kWp (genérica)', tipo: 'mao_de_obra', categoria: 'Mão de obra', unidade: 'kWp', fracionavel: true, preco: '500.00', base: 'por_kwp' },
  { codigo: 'GEN-PRJ', nome: 'Projeto e homologação (genérico)', tipo: 'servico', categoria: 'Projeto e homologação', unidade: 'un', fracionavel: false, preco: '900.00', base: 'por_projeto' },
];

async function gravarMercadologico(transacao: Knex.Transaction): Promise<Map<string, number>> {
  const ids = new Map<string, number>();
  const inserir = async (nome: string, nivel: number, paiId: number | null) => {
    const [{ id }] = await transacao('categoria_produto').insert({ nome, nivel, pai_id: paiId }).returning('id');
    if (nivel === 2) ids.set(nome, id);
    return id;
  };
  for (const [departamento, categorias] of MERCADOLOGICO) {
    const departamentoId = await inserir(departamento, 1, null);
    for (const [categoria, subcategorias] of categorias) {
      const categoriaId = await inserir(categoria, 2, departamentoId);
      for (const subcategoria of subcategorias) await inserir(subcategoria, 3, categoriaId);
    }
  }
  return ids;
}

async function gravarKitGenerico(transacao: Knex.Transaction, categorias: Map<string, number>): Promise<void> {
  const [{ id: kitId }] = await transacao('kit')
    .insert({ nome: 'Kit padrão genérico', descricao: 'Produtos sem marca e preços ilustrativos, para a gestão substituir.', padrao: true })
    .returning('id');
  for (const produto of KIT_GENERICO) {
    const deGeracao = produto.potenciaW !== undefined;
    const [{ id: equipamentoId }] = await transacao('equipamento').insert({
      codigo: produto.codigo, nome: produto.nome, tipo: produto.tipo, categoria_id: categorias.get(produto.categoria), unidade: produto.unidade,
      fracionavel: produto.fracionavel, preco: produto.preco, potencia_w: produto.potenciaW ?? null,
      fabricante: deGeracao ? 'Genérico' : null, modelo: deGeracao ? produto.codigo : null,
    }).returning('id');
    await transacao('kit_item').insert({ kit_id: kitId, equipamento_id: equipamentoId, base: produto.base, fator: '1' });
  }
}

async function gravarConfiguracaoComercial(transacao: Knex.Transaction): Promise<void> {
  await transacao('configuracao_comercial').insert({ margem: '0.20', mao_de_obra_no_orcamento: 'item', validade_dias: 10, limite_desconto: '0.10' });
  await transacao('forma_pagamento').insert([
    { tipo: 'avista', nome: 'À vista', desconto_avista: '0.05', ativa: true },
    { tipo: 'parcelado', nome: 'Cartão de crédito', parcelas_maximas: 12 },
    { tipo: 'financiado', nome: 'Financiamento solar', parcelas_maximas: 120, carencia_maxima_dias: 120 },
  ]);
}

// Apaga os dados de usuário e grava os valores iniciais, numa transação: ou volta tudo, ou nada muda.
export async function resetarDadosDeUsuario(): Promise<void> {
  await db.transaction(async (transacao) => {
    await transacao.raw('truncate table ?? restart identity cascade', [TABELAS_DE_DADOS_DE_USUARIO]);
    await gravarConfiguracaoComercial(transacao);
    await gravarKitGenerico(transacao, await gravarMercadologico(transacao));
  });
}
