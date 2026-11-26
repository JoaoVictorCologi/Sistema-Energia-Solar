import type { Knex } from 'knex';

// Mercadológico: a classificação dos produtos em até três níveis (departamento › categoria › subcategoria).
// O produto fica sempre numa categoria sem subcategorias. Esta é a proposta inicial: a gestão a ajusta pelo painel.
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

async function inserir(knex: Knex, nome: string, nivel: number, paiId: number | null): Promise<number> {
  const [{ id }] = await knex('categoria_produto').insert({ nome, nivel, pai_id: paiId }).returning('id');
  return id;
}

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('categoria_produto', (tabela) => {
    tabela.increments('id');
    // Vazio no departamento, o primeiro nível.
    tabela.integer('pai_id').references('id').inTable('categoria_produto').index();
    tabela.smallint('nivel').notNullable();
    tabela.string('nome', 80).notNullable();
    tabela.boolean('ativa').notNullable().defaultTo(true);
    tabela.timestamp('criado_em', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    tabela.timestamp('atualizado_em', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
  await knex.raw('alter table categoria_produto add constraint categoria_produto_nivel_check check (nivel between 1 and 3 and (nivel = 1) = (pai_id is null))');
  // O mesmo nome não se repete sob o mesmo pai, sem diferenciar maiúsculas.
  await knex.raw('create unique index categoria_produto_nome_unico on categoria_produto (coalesce(pai_id, 0), lower(nome))');

  for (const [departamento, categorias] of MERCADOLOGICO) {
    const departamentoId = await inserir(knex, departamento, 1, null);
    for (const [categoria, subcategorias] of categorias) {
      const categoriaId = await inserir(knex, categoria, 2, departamentoId);
      for (const subcategoria of subcategorias) await inserir(knex, subcategoria, 3, categoriaId);
    }
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('categoria_produto');
}
