import type { Knex } from 'knex';

// O cadastro passa de módulos e inversores para qualquer produto ou serviço, classificado no mercadológico.
// Módulos e inversores seguem com fabricante, modelo e potência obrigatórios, porque entram no dimensionamento.

async function categoriaPorNome(knex: Knex, nome: string): Promise<number> {
  const linha = await knex('categoria_produto').where({ nome, nivel: 2 }).first('id');
  if (!linha) throw new Error(`Categoria ${nome} não encontrada no mercadológico.`);
  return linha.id;
}

export async function up(knex: Knex): Promise<void> {
  await knex.raw('alter table equipamento drop constraint equipamento_tipo_check');
  await knex.raw("alter table equipamento add constraint equipamento_tipo_check check (tipo in ('modulo', 'inversor', 'material', 'servico'))");
  await knex.schema.alterTable('equipamento', (tabela) => {
    // Código interno (SKU), opcional e único quando preenchido.
    tabela.string('codigo', 40).unique();
    tabela.string('nome', 150);
    tabela.integer('categoria_id').references('id').inTable('categoria_produto').index();
    tabela.string('unidade', 10).notNullable().defaultTo('un');
    // A quantidade calculada sobe para o múltiplo seguinte (caixa com 100 parafusos, rolo de 50 m).
    tabela.decimal('multiplo_venda', 10, 2);
    // Pares de nome e valor: [{ "nome": "Bitola", "valor": "6 mm²" }].
    tabela.jsonb('especificacoes').notNullable().defaultTo(knex.raw("'[]'::jsonb"));
    tabela.string('registro_inmetro', 40);
    tabela.string('fabricante', 80).nullable().alter();
    tabela.string('modelo', 120).nullable().alter();
    tabela.decimal('potencia_w', 10, 1).nullable().alter();
  });

  // Os módulos e inversores já cadastrados ganham nome e categoria.
  const nome = knex.raw("fabricante || ' ' || modelo");
  await knex('equipamento').where({ tipo: 'modulo' }).update({ nome, categoria_id: await categoriaPorNome(knex, 'Módulos fotovoltaicos') });
  await knex('equipamento').where({ tipo: 'inversor' }).update({ nome, categoria_id: await categoriaPorNome(knex, 'Inversores') });

  await knex.schema.alterTable('equipamento', (tabela) => {
    tabela.string('nome', 150).notNullable().alter();
    tabela.integer('categoria_id').notNullable().alter();
  });
  await knex.raw("alter table equipamento add constraint equipamento_unidade_check check (unidade in ('un', 'par', 'cx', 'kit', 'm', 'kwp'))");
  await knex.raw('alter table equipamento add constraint equipamento_multiplo_check check (multiplo_venda is null or multiplo_venda > 0)');
  await knex.raw("alter table equipamento add constraint equipamento_geracao_check check (tipo not in ('modulo', 'inversor') or (fabricante is not null and modelo is not null and potencia_w is not null))");
}

// Volta a só módulos e inversores: materiais e serviços cadastrados se perdem.
export async function down(knex: Knex): Promise<void> {
  await knex.raw('alter table equipamento drop constraint equipamento_geracao_check');
  await knex.raw('alter table equipamento drop constraint equipamento_multiplo_check');
  await knex.raw('alter table equipamento drop constraint equipamento_unidade_check');
  await knex('equipamento').whereIn('tipo', ['material', 'servico']).del();
  await knex.raw('alter table equipamento drop constraint equipamento_tipo_check');
  await knex.raw("alter table equipamento add constraint equipamento_tipo_check check (tipo in ('modulo', 'inversor'))");
  await knex.schema.alterTable('equipamento', (tabela) => {
    tabela.dropColumns('codigo', 'nome', 'categoria_id', 'unidade', 'multiplo_venda', 'especificacoes', 'registro_inmetro');
    tabela.string('fabricante', 80).notNullable().alter();
    tabela.string('modelo', 120).notNullable().alter();
    tabela.decimal('potencia_w', 10, 1).notNullable().alter();
  });
}
