import type { Knex } from 'knex';

// O orçamento passa a ser uma lista de itens, montada a partir de um kit e editável. A instalação por kWp sai da
// configuração comercial: a mão de obra vira um produto próprio, e a gestão escolhe como ela aparece ao cliente.
// A unidade do produto deixa de ser uma lista fixa: o cadastro diz qual é e se a quantidade aceita fração.

export async function up(knex: Knex): Promise<void> {
  await knex.raw('alter table equipamento drop constraint equipamento_unidade_check');
  await knex.raw('alter table equipamento drop constraint equipamento_tipo_check');
  await knex.raw("alter table equipamento add constraint equipamento_tipo_check check (tipo in ('modulo', 'inversor', 'material', 'servico', 'mao_de_obra'))");
  await knex.schema.alterTable('equipamento', (tabela) => {
    tabela.string('unidade', 20).notNullable().defaultTo('un').alter();
    tabela.boolean('fracionavel').notNullable().defaultTo(false);
  });
  await knex('equipamento').whereIn('unidade', ['m', 'kwp']).update({ fracionavel: true });
  await knex('equipamento').where({ unidade: 'kwp' }).update({ unidade: 'kWp' });
  await knex('equipamento').where({ codigo: 'GEN-MO' }).update({ tipo: 'mao_de_obra' });
  await knex.raw("alter table equipamento add constraint equipamento_fracionavel_check check (not fracionavel or tipo not in ('modulo', 'inversor'))");

  await knex.schema.alterTable('configuracao_comercial', (tabela) => {
    tabela.dropColumn('instalacao_por_kwp');
    // item: a mão de obra aparece como item; nos_itens: some e entra no valor de cada item; no_total: some e o documento mostra só o total.
    tabela.string('mao_de_obra_no_orcamento', 10).notNullable().defaultTo('item');
  });
  await knex.raw("alter table configuracao_comercial add constraint configuracao_mao_de_obra_check check (mao_de_obra_no_orcamento in ('item', 'nos_itens', 'no_total'))");

  await knex.schema.createTable('proposta_item', (tabela) => {
    tabela.increments('id');
    tabela.integer('proposta_id').notNullable().references('id').inTable('proposta').onDelete('CASCADE').index();
    tabela.integer('equipamento_id').notNullable().references('id').inTable('equipamento').index();
    // kit: a quantidade sai da regra (base e fator) a cada cálculo; manual: a quantidade é a que o operador informou.
    tabela.enu('origem', ['kit', 'manual']).notNullable();
    tabela.enu('base', ['dimensionamento', 'por_projeto', 'por_modulo', 'por_kwp', 'por_inversor']);
    tabela.decimal('fator', 12, 4);
    tabela.decimal('quantidade', 12, 2);
    tabela.integer('criado_por').references('id').inTable('usuario');
    tabela.timestamp('criado_em', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    tabela.timestamp('atualizado_em', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    tabela.unique(['proposta_id', 'equipamento_id']);
  });
  await knex.raw("alter table proposta_item add constraint proposta_item_regra_check check ((origem = 'kit' and base is not null and fator > 0) or (origem = 'manual' and quantidade > 0))");
}

// Volta à instalação por kWp (R$ 700, o valor inicial) e à lista fixa de unidades; os itens dos orçamentos se perdem.
export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('proposta_item');
  await knex.raw('alter table configuracao_comercial drop constraint configuracao_mao_de_obra_check');
  await knex.schema.alterTable('configuracao_comercial', (tabela) => {
    tabela.dropColumn('mao_de_obra_no_orcamento');
    tabela.decimal('instalacao_por_kwp', 12, 2).notNullable().defaultTo('700.00');
  });
  await knex.raw('alter table equipamento drop constraint equipamento_fracionavel_check');
  await knex.raw('alter table equipamento drop constraint equipamento_tipo_check');
  await knex('equipamento').where({ tipo: 'mao_de_obra' }).update({ tipo: 'servico' });
  await knex.raw("alter table equipamento add constraint equipamento_tipo_check check (tipo in ('modulo', 'inversor', 'material', 'servico'))");
  await knex('equipamento').where({ unidade: 'kWp' }).update({ unidade: 'kwp' });
  await knex('equipamento').whereNotIn('unidade', ['un', 'par', 'cx', 'kit', 'm', 'kwp']).update({ unidade: 'un' });
  await knex.schema.alterTable('equipamento', (tabela) => {
    tabela.dropColumn('fracionavel');
    tabela.string('unidade', 10).notNullable().defaultTo('un').alter();
  });
  await knex.raw("alter table equipamento add constraint equipamento_unidade_check check (unidade in ('un', 'par', 'cx', 'kit', 'm', 'kwp'))");
}
