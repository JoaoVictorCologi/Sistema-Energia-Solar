import type { Knex } from 'knex';

// Trocar ou redefinir a senha encerra as sessões abertas: o token emitido antes desta data deixa de valer.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('usuario', (tabela) => {
    tabela.timestamp('sessoes_validas_desde', { useTz: true });
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('usuario', (tabela) => {
    tabela.dropColumn('sessoes_validas_desde');
  });
}
