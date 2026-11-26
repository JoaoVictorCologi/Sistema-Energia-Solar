// Roda uma vez, antes dos testes no banco real: apaga os dados da execução anterior, desfaz todas as migrations
// e aplica de novo. Confere o up e o down de cada migration e deixa o banco só com os valores iniciais.
import { db } from '../../database/conexao.ts';

const TABELAS_DO_KNEX = ['knex_migrations', 'knex_migrations_lock'];

async function apagarTodosOsDados(): Promise<void> {
  const tabelas: string[] = await db('pg_tables').where({ schemaname: 'public' }).whereNotIn('tablename', TABELAS_DO_KNEX).pluck('tablename');
  if (tabelas.length > 0) await db.raw('truncate table ?? restart identity cascade', [tabelas]);
}

export async function setup(): Promise<void> {
  try {
    await db.migrate.latest();
    await apagarTodosOsDados();
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
  } finally {
    await db.destroy();
  }
}
