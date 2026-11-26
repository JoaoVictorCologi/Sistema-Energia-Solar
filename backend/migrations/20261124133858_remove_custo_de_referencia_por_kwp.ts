import type { Knex } from 'knex';

// O investimento estimado do simulador passa a vir do kit padrão: o custo de referência por kWp deixa de existir.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('configuracao_comercial', (tabela) => {
    tabela.dropColumn('custo_referencia_por_kwp');
  });
}

// O valor de cada configuração antiga se perde: volta com o valor inicial.
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('configuracao_comercial', (tabela) => {
    tabela.decimal('custo_referencia_por_kwp', 12, 2).notNullable().defaultTo('4000.00');
  });
}
