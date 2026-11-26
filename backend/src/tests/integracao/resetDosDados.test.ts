import { afterAll, describe, expect, it } from 'vitest';
import { db } from '../../database/conexao.ts';
import { resetarDadosDeUsuario } from '../../repositories/dadosIniciaisRepository.ts';
import { criarUsuarioDeTeste, prepararMunicipioDeTeste } from './apoio.ts';

// O reset apaga os dados de usuário, inclusive produtos e kits. O que ele grava de novo é igual ao que as migrations
// deixam num banco novo, e os dados de raiz ficam.
async function estadoInicial() {
  const categorias = await db('categoria_produto as c').leftJoin('categoria_produto as p', 'p.id', 'c.pai_id')
    .select('c.nome', 'c.nivel', 'p.nome as pai', 'c.ativa').orderBy(['c.nivel', 'c.nome']);
  const produtos = await db('equipamento as e').join('categoria_produto as c', 'c.id', 'e.categoria_id')
    .select('e.codigo', 'e.nome', 'e.tipo', 'e.unidade', 'e.fracionavel', 'e.preco', 'e.potencia_w', 'e.fabricante', 'e.modelo', 'c.nome as categoria', 'e.ativo')
    .orderBy('e.codigo');
  const kits = await db('kit').select('nome', 'descricao', 'padrao', 'ativo').orderBy('nome');
  const itensDosKits = await db('kit_item as i').join('equipamento as e', 'e.id', 'i.equipamento_id').select('e.codigo', 'i.base', 'i.fator').orderBy('e.codigo');
  const configuracao = await db('configuracao_comercial').select('margem', 'mao_de_obra_no_orcamento', 'validade_dias', 'limite_desconto');
  const formas = await db('forma_pagamento')
    .select('tipo', 'nome', 'taxa_mensal', 'parcelas_minimas', 'parcelas_maximas', 'entrada_minima', 'carencia_maxima_dias', 'desconto_avista', 'ativa').orderBy('nome');
  return { categorias, configuracao, formas, produtos, kits, itensDosKits };
}

// Os outros arquivos usam o kit genérico das migrations: o banco volta ao estado de recém-migrado ao terminar.
afterAll(async () => {
  await db.migrate.rollback(undefined, true);
  await db.migrate.latest();
  await db.destroy();
});

describe('reset dos dados de usuário', () => {
  it('apaga produtos e kits, volta o resto ao estado de um banco novo e mantém os dados de raiz', async () => {
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    const doBancoNovo = await estadoInicial();
    await prepararMunicipioDeTeste();
    await criarUsuarioDeTeste('gestor', 'gestor.reset@teste.local');
    await db('equipamento').where({ codigo: 'GEN-MOD-550' }).update({ preco: '999.00' });

    await resetarDadosDeUsuario();

    const { produtos, kits, itensDosKits, ...valoresIniciais } = await estadoInicial();
    const { produtos: _produtos, kits: _kits, itensDosKits: _itens, ...valoresDoBancoNovo } = doBancoNovo;
    expect(doBancoNovo.produtos.length).toBeGreaterThan(0);
    expect({ produtos, kits, itensDosKits }).toEqual({ produtos: [], kits: [], itensDosKits: [] });
    expect(valoresIniciais).toEqual(valoresDoBancoNovo);
    expect(await db('usuario').count({ total: '*' }).first()).toEqual({ total: '0' });
    expect(await db('municipio').where({ codigo_ibge: 9999999 }).first('nome')).toEqual({ nome: 'Cidade de Teste' });
    expect(await db('tarifa').count({ total: '*' }).first()).not.toEqual({ total: '0' });
  });
});
