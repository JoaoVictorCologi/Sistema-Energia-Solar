// Dados de usuário: o que a equipe cadastra e muda (clientes, simulações, orçamentos, cadastro de produtos, kits,
// configuração comercial e usuários). Os dados de raiz (municípios, irradiação, distribuidoras, tarifas, bandeiras,
// indicadores, cache de CEP e o registro das importações) vêm das fontes externas e nunca saem num reset.
// O reset deixa o banco sem produtos e sem kits, para a equipe cadastrar os reais. Mercadológico, configuração comercial
// e formas de pagamento voltam aos valores iniciais, os mesmos das migrations; o teste no banco real confere.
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

async function gravarMercadologico(transacao: Knex.Transaction): Promise<void> {
  const inserir = async (nome: string, nivel: number, paiId: number | null): Promise<number> => {
    const [{ id }] = await transacao('categoria_produto').insert({ nome, nivel, pai_id: paiId }).returning('id');
    return id;
  };
  for (const [departamento, categorias] of MERCADOLOGICO) {
    const departamentoId = await inserir(departamento, 1, null);
    for (const [categoria, subcategorias] of categorias) {
      const categoriaId = await inserir(categoria, 2, departamentoId);
      for (const subcategoria of subcategorias) await inserir(subcategoria, 3, categoriaId);
    }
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
    await gravarMercadologico(transacao);
  });
}
