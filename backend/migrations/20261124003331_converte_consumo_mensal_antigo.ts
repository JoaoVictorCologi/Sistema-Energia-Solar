import type { Knex } from 'knex';

// Simulações feitas antes do histórico na ordem da conta guardam o consumo de cada mês em consumoMensalKwh, de
// janeiro a dezembro. O código atual só lê historicoDeConsumo: sem esta conversão, um orçamento novo dessas
// simulações perderia a variação entre os meses, e a equipe deixaria de ver o histórico informado.
// Nenhum mês se perde: o mais recente passa a ser o mês da simulação, e cada valor fica no mesmo mês do calendário.

interface PedidoGravado {
  consumoMensalKwh?: string[];
  historicoDeConsumo?: { mesMaisRecente: string; kwh: string[] };
  [campo: string]: unknown;
}

interface EntradaGravada {
  pedido: PedidoGravado;
  [campo: string]: unknown;
}

interface LinhaDaSimulacao {
  id: number;
  criado_em: Date;
  entrada: EntradaGravada;
}

// Na ordem da conta, a posição p é o mês mais recente menos p; de janeiro a dezembro, o índice é o mês menos 1.
function indiceNoCalendario(mesMaisRecente: string, posicao: number): number {
  return (Number(mesMaisRecente.slice(5, 7)) - 1 - posicao + 120) % 12;
}

function mesEmSaoPaulo(data: Date): string {
  return data.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);
}

function simulacoesCom(knex: Knex, campo: string): Promise<LinhaDaSimulacao[]> {
  return knex('simulacao').select('id', 'criado_em', 'entrada').whereRaw("jsonb_exists(entrada->'pedido', ?)", [campo]);
}

export async function up(knex: Knex): Promise<void> {
  for (const { id, criado_em: criadoEm, entrada } of await simulacoesCom(knex, 'consumoMensalKwh')) {
    const { consumoMensalKwh = [], ...pedido } = entrada.pedido;
    const mesMaisRecente = mesEmSaoPaulo(criadoEm);
    const kwh = Array.from({ length: 12 }, (_, posicao) => consumoMensalKwh[indiceNoCalendario(mesMaisRecente, posicao)]);
    await knex('simulacao').where({ id }).update({ entrada: { ...entrada, pedido: { ...pedido, historicoDeConsumo: { mesMaisRecente, kwh } } } });
  }
}

// Volta ao formato de janeiro a dezembro, o único que o código anterior lê.
export async function down(knex: Knex): Promise<void> {
  for (const { id, entrada } of await simulacoesCom(knex, 'historicoDeConsumo')) {
    const { historicoDeConsumo, ...pedido } = entrada.pedido;
    if (!historicoDeConsumo) continue;
    const consumoMensalKwh = new Array<string>(12);
    historicoDeConsumo.kwh.forEach((valor, posicao) => {
      consumoMensalKwh[indiceNoCalendario(historicoDeConsumo.mesMaisRecente, posicao)] = valor;
    });
    await knex('simulacao').where({ id }).update({ entrada: { ...entrada, pedido: { ...pedido, consumoMensalKwh } } });
  }
}
