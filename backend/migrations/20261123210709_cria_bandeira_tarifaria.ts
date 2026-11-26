import type { Knex } from 'knex';

// Bandeira tarifária acionada pela ANEEL em cada mês, com o adicional cobrado por kWh consumido.
// A simulação usa a média dos últimos 12 meses.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('bandeira_tarifaria', (tabela) => {
    tabela.increments('id');
    // Primeiro dia do mês de competência.
    tabela.date('competencia').notNullable().unique();
    tabela.enu('nome', ['verde', 'amarela', 'vermelha_p1', 'vermelha_p2', 'escassez_hidrica']).notNullable();
    // Reais por kWh, sem impostos (a ANEEL publica por MWh; a importação divide por 1000). Zero na verde.
    tabela.decimal('adicional_rs_kwh', 10, 6).notNullable();
    tabela.integer('importacao_id').references('id').inTable('importacao');
    tabela.timestamp('criado_em', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    tabela.timestamp('atualizado_em', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('bandeira_tarifaria');
}
