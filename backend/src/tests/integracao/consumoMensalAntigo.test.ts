import { Decimal } from 'decimal.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarApp } from '../../app.ts';
import { db } from '../../database/conexao.ts';
import { down, up } from '../../../migrations/20261124003331_converte_consumo_mensal_antigo.ts';
import { deJaneiroADezembro } from '../../services/refinamento.ts';
import { prepararMunicipioDeTeste, simularNoMunicipioDeTeste } from './apoio.ts';

// Consumo de janeiro a dezembro, como as simulações antigas gravavam: cada mês com um valor diferente.
const JANEIRO_A_DEZEMBRO = ['100', '110', '120', '130', '140', '150', '160', '170', '180', '190', '200', '210'];
let codigo = '';

const pedidoGravado = async () => (await db('simulacao').where({ codigo }).first('entrada')).entrada.pedido;

beforeAll(async () => {
  await prepararMunicipioDeTeste();
  codigo = await simularNoMunicipioDeTeste(criarApp());
  // A simulação passa a ter o formato antigo, feita em março (São Paulo).
  const { entrada } = await db('simulacao').where({ codigo }).first('entrada');
  const { historicoDeConsumo: _novo, ...pedido } = entrada.pedido;
  await db('simulacao').where({ codigo }).update({
    criado_em: new Date('2026-03-10T15:00:00Z'), entrada: { ...entrada, pedido: { ...pedido, consumoMensalKwh: JANEIRO_A_DEZEMBRO } },
  });
});

afterAll(() => db.destroy());

describe('conversão do consumo mensal antigo', () => {
  it('reescreve o pedido na ordem da conta, a partir do mês da simulação, sem perder nenhum mês', async () => {
    await up(db);

    const pedido = await pedidoGravado();
    expect(pedido).not.toHaveProperty('consumoMensalKwh');
    expect(pedido.historicoDeConsumo.mesMaisRecente).toBe('2026-03');
    expect(pedido.historicoDeConsumo.kwh.slice(0, 4)).toEqual(['120', '110', '100', '210']);
    const deVolta = deJaneiroADezembro({ mesMaisRecente: '2026-03', kwh: pedido.historicoDeConsumo.kwh.map((valor: string) => new Decimal(valor)) });
    expect(deVolta.map(String)).toEqual(JANEIRO_A_DEZEMBRO);
  });

  it('o down devolve o formato antigo, e aplicar de novo dá o mesmo resultado', async () => {
    const convertido = await pedidoGravado();

    await down(db);
    expect((await pedidoGravado()).consumoMensalKwh).toEqual(JANEIRO_A_DEZEMBRO);
    await up(db);

    expect(await pedidoGravado()).toEqual(convertido);
  });
});
