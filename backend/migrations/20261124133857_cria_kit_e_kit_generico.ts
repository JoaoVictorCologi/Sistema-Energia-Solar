import type { Knex } from 'knex';

// Kit: o conjunto de produtos de uma instalação e a regra de quantidade de cada um. O kit padrão é o que o simulador
// público usa para estimar o investimento. Módulo e inversores entram pelo dimensionamento; os outros itens, por
// projeto, por módulo, por kWp ou por inversor.
//
// O kit genérico abaixo é o ponto de partida, sem marca e com preços ilustrativos, calibrados para dar perto de
// R$ 4.000 por kWp com a margem inicial de 20%. A gestão troca os produtos e os preços pelo painel.
const POTENCIAS_DOS_INVERSORES_KW = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 50, 75];

interface ProdutoGenerico {
  codigo: string;
  nome: string;
  tipo: 'modulo' | 'inversor' | 'material' | 'servico';
  categoria: string;
  unidade: string;
  preco: string;
  potenciaW?: string;
  base: string;
  fator: string;
}

const GENERICOS: ProdutoGenerico[] = [
  { codigo: 'GEN-MOD-550', nome: 'Módulo fotovoltaico 550 W (genérico)', tipo: 'modulo', categoria: 'Módulos fotovoltaicos', unidade: 'un', preco: '650.00', potenciaW: '550', base: 'dimensionamento', fator: '1' },
  ...POTENCIAS_DOS_INVERSORES_KW.map((kw) => ({
    codigo: `GEN-INV-${kw}`, nome: `Inversor ${kw} kW (genérico)`, tipo: 'inversor' as const, categoria: 'Inversores', unidade: 'un',
    preco: (1200 + 600 * kw).toFixed(2), potenciaW: String(kw * 1000), base: 'dimensionamento', fator: '1',
  })),
  { codigo: 'GEN-EST', nome: 'Estrutura de fixação por módulo (genérica)', tipo: 'material', categoria: 'Kits de estrutura', unidade: 'un', preco: '120.00', base: 'por_modulo', fator: '1' },
  { codigo: 'GEN-ELE', nome: 'Cabos, conectores e proteções por kWp (genérico)', tipo: 'material', categoria: 'Kits elétricos', unidade: 'kwp', preco: '200.00', base: 'por_kwp', fator: '1' },
  { codigo: 'GEN-MO', nome: 'Mão de obra de instalação por kWp (genérica)', tipo: 'servico', categoria: 'Mão de obra', unidade: 'kwp', preco: '500.00', base: 'por_kwp', fator: '1' },
  { codigo: 'GEN-PRJ', nome: 'Projeto e homologação (genérico)', tipo: 'servico', categoria: 'Projeto e homologação', unidade: 'un', preco: '900.00', base: 'por_projeto', fator: '1' },
];

async function categoriaPorNome(knex: Knex, nome: string): Promise<number> {
  const linha = await knex('categoria_produto').where({ nome, nivel: 2 }).first('id');
  if (!linha) throw new Error(`Categoria ${nome} não encontrada no mercadológico.`);
  return linha.id;
}

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('kit', (tabela) => {
    tabela.increments('id');
    tabela.string('nome', 80).notNullable().unique();
    tabela.string('descricao', 300);
    tabela.boolean('padrao').notNullable().defaultTo(false);
    tabela.boolean('ativo').notNullable().defaultTo(true);
    tabela.timestamp('criado_em', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    tabela.timestamp('atualizado_em', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
  // Um kit padrão só.
  await knex.raw('create unique index kit_padrao_unico on kit (padrao) where padrao');
  await knex.schema.createTable('kit_item', (tabela) => {
    tabela.increments('id');
    tabela.integer('kit_id').notNullable().references('id').inTable('kit').onDelete('CASCADE').index();
    tabela.integer('equipamento_id').notNullable().references('id').inTable('equipamento').index();
    tabela.enu('base', ['dimensionamento', 'por_projeto', 'por_modulo', 'por_kwp', 'por_inversor']).notNullable();
    // Quantidade por unidade da base. No dimensionamento, quem decide é o cálculo.
    tabela.decimal('fator', 12, 4).notNullable().defaultTo(1);
    tabela.timestamp('criado_em', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    tabela.timestamp('atualizado_em', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    tabela.unique(['kit_id', 'equipamento_id']);
  });
  await knex.raw('alter table kit_item add constraint kit_item_fator_check check (fator > 0)');

  const [{ id: kitId }] = await knex('kit')
    .insert({ nome: 'Kit padrão genérico', descricao: 'Produtos sem marca e preços ilustrativos, para a gestão substituir.', padrao: true })
    .returning('id');
  for (const produto of GENERICOS) {
    const [{ id: equipamentoId }] = await knex('equipamento').insert({
      codigo: produto.codigo, nome: produto.nome, tipo: produto.tipo, categoria_id: await categoriaPorNome(knex, produto.categoria),
      unidade: produto.unidade, preco: produto.preco, potencia_w: produto.potenciaW ?? null,
      fabricante: produto.potenciaW ? 'Genérico' : null, modelo: produto.potenciaW ? produto.codigo : null,
    }).returning('id');
    await knex('kit_item').insert({ kit_id: kitId, equipamento_id: equipamentoId, base: produto.base, fator: produto.fator });
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('kit_item');
  await knex.schema.dropTable('kit');
  await knex('equipamento').whereIn('codigo', GENERICOS.map(({ codigo }) => codigo)).del();
}
