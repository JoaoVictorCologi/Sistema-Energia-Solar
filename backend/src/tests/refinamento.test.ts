import { Decimal } from 'decimal.js';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarApp } from '../app.ts';
import { buscarCodigoIbgeDoCep } from '../repositories/cepRepository.ts';
import { buscarConfiguracaoComercial } from '../repositories/configuracoesRepository.ts';
import { listarDistribuidorasDoMunicipio } from '../repositories/distribuidorasRepository.ts';
import { listarUltimasBandeiras } from '../repositories/bandeirasRepository.ts';
import { buscarKitPadrao, listarItensDoKit } from '../repositories/kitsRepository.ts';
import { buscarUltimoIndicador } from '../repositories/indicadoresRepository.ts';
import { buscarIrradiacaoDoMunicipio } from '../repositories/irradiacaoRepository.ts';
import { buscarMunicipio } from '../repositories/municipiosRepository.ts';
import { inserirSimulacao } from '../repositories/simulacoesRepository.ts';
import type { SimulacaoFormatada } from '../services/simulacaoFormato.ts';
import { buscarTarifaVigente, listarCnpjsComTarifaDesde } from '../repositories/tarifasRepository.ts';
import {
  aliquotaDaConta, consumoDoPedido, deJaneiroADezembro, fatorDoTelhado, modulosNaArea, simultaneidadeDoPedido,
} from '../services/refinamento.ts';
import { CONFIGURACAO_INICIAL } from './apoio/comercialDeTeste.ts';
import { hojeEmSaoPaulo } from '../utils/datas.ts';
import { bandeirasAte, mesesVerdes } from './apoio/bandeirasDeTeste.ts';
import { ITENS_DO_KIT_DE_TESTE, KIT_PADRAO_DE_TESTE } from './apoio/kitDeTeste.ts';

// O histórico vale para o mês atual ou um dos 12 anteriores, no horário de São Paulo.
const MES_ATUAL = hojeEmSaoPaulo(new Date()).slice(0, 7);

vi.mock('../repositories/cepRepository.ts', () => ({ buscarCodigoIbgeDoCep: vi.fn(), salvarCepNoCache: vi.fn() }));
vi.mock('../repositories/configuracoesRepository.ts', () => ({ buscarConfiguracaoComercial: vi.fn() }));
vi.mock('../repositories/municipiosRepository.ts', () => ({ buscarMunicipio: vi.fn() }));
vi.mock('../repositories/distribuidorasRepository.ts', () => ({ listarDistribuidorasDoMunicipio: vi.fn(), listarDistribuidorasDaUf: vi.fn() }));
vi.mock('../repositories/tarifasRepository.ts', () => ({ buscarTarifaVigente: vi.fn(), buscarUltimaTarifaComFioB: vi.fn(), listarCnpjsComTarifaDesde: vi.fn() }));
vi.mock('../repositories/irradiacaoRepository.ts', () => ({ buscarIrradiacaoDoMunicipio: vi.fn() }));
vi.mock('../repositories/indicadoresRepository.ts', () => ({ buscarUltimoIndicador: vi.fn() }));
vi.mock('../repositories/bandeirasRepository.ts', () => ({ listarUltimasBandeiras: vi.fn() }));
vi.mock('../repositories/kitsRepository.ts', () => ({ buscarKitPadrao: vi.fn(), listarItensDoKit: vi.fn() }));
vi.mock('../repositories/simulacoesRepository.ts', () => ({ inserirSimulacao: vi.fn() }));

// Mococa-SP no Atlas, tarifa B1 da CPFL Santa Cruz: a tarifa com impostos dá R$ 1,062196/kWh.
const SANTA_CRUZ = { id: 1, cnpj: '53859112000169', sigla: 'CPFL Santa Cruz', conjuntos: 1, sugerida: true };
const HSP_MOCOCA = ['5.099', '5.569', '5.31', '5.47', '5', '4.881', '5.072', '5.76', '5.326', '5.407', '5.252', '5.251'];
const TARIFA_B1 = {
  id: 41, subgrupo: 'B1', modalidade: 'Convencional', classe: 'Residencial', subclasse: 'Residencial',
  te: new Decimal('0.25219'), tusd: new Decimal('0.56039'), fioB: new Decimal('0.272853'), inicioVigencia: '2026-04-22', fimVigencia: '2027-04-21',
};
const PEDIDO = { cep: '13730-250', tipoLigacao: 'monofasico', consumoMedioKwh: 400 };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed'); }));
  vi.mocked(buscarCodigoIbgeDoCep).mockResolvedValue(3530508);
  vi.mocked(buscarMunicipio).mockResolvedValue({ codigoIbge: 3530508, nome: 'Mococa', uf: 'SP' });
  vi.mocked(listarDistribuidorasDoMunicipio).mockResolvedValue([SANTA_CRUZ]);
  vi.mocked(listarCnpjsComTarifaDesde).mockResolvedValue(new Set([SANTA_CRUZ.cnpj]));
  vi.mocked(buscarTarifaVigente).mockResolvedValue(TARIFA_B1);
  vi.mocked(buscarIrradiacaoDoMunicipio).mockResolvedValue({ id: 7, hspAnual: new Decimal('5.283'), hspMensal: HSP_MOCOCA.map((hsp) => new Decimal(hsp)) });
  vi.mocked(buscarUltimoIndicador).mockImplementation(async (serie) => ({ data: '2026-09-01', valor: new Decimal(serie === 432 ? '13.75' : '4.58') }));
  vi.mocked(listarUltimasBandeiras).mockImplementation(mesesVerdes);
  vi.mocked(buscarKitPadrao).mockResolvedValue(KIT_PADRAO_DE_TESTE);
  vi.mocked(listarItensDoKit).mockResolvedValue(ITENS_DO_KIT_DE_TESTE);
  vi.mocked(inserirSimulacao).mockResolvedValue('a1f811c5-cd03-45d1-b9aa-f107b9eefb47');
  vi.mocked(buscarConfiguracaoComercial).mockResolvedValue(CONFIGURACAO_INICIAL);
});
afterEach(() => vi.unstubAllGlobals());

const enviar = (corpo: object) => request(criarApp()).post('/api/simulacoes').send(corpo);
// O resultado completo, gravado para a área restrita: é nele que as premissas e os alertas técnicos ficam.
const simular = async (extra: object = {}) => {
  const resposta = await enviar({ ...PEDIDO, ...extra });
  expect(resposta.status).toBe(201);
  return vi.mocked(inserirSimulacao).mock.calls.at(-1)![0].resultado as SimulacaoFormatada;
};
const codigosDosAlertas = (simulacao: { alertas: { codigo: string }[] }) => simulacao.alertas.map((alerta) => alerta.codigo);
const semCodigo = ({ codigo: _codigo, ...simulacao }: Record<string, unknown>) => simulacao;

describe('sem responder nada', () => {
  it('o pedido antigo dá o mesmo resultado de sempre, tudo marcado como estimado', async () => {
    const simulacao = await simular();

    expect(simulacao.dimensionamento).toEqual({ numeroModulos: 6, potenciaModuloW: 550, kwpInstalado: 3.3, inversorKw: 3 });
    expect(simulacao.investimentoEstimado.valor).toBe(13200);
    expect(simulacao.premissas).toMatchObject({ simultaneidade: 0.3, performanceRatio: 0.78, tarifaComImpostos: 1.062196, regime: 'GD_II', telhado: { fator: 1 } });
    expect(simulacao.premissas.origem).toEqual({ performanceRatio: 'estimado', simultaneidade: 'estimado', tributos: 'estimado', telhado: 'estimado', consumoMensal: 'estimado' });
    expect(simulacao).not.toHaveProperty('parcelaEstimada');
  });

  it('respostas vazias não mudam o cálculo', async () => {
    expect(semCodigo(await simular({ telhado: {} }))).toEqual(semCodigo(await simular()));
  });
});

describe('entradas inválidas', () => {
  it.each([
    ['conta com valor zero', { conta: { valorReais: 0, consumoKwh: 300 } }, 'conta.valorReais'],
    ['conta sem consumo', { conta: { valorReais: 300 } }, 'conta.consumoKwh'],
    ['iluminação maior que a conta', { conta: { valorReais: 100, consumoKwh: 100, iluminacaoPublicaReais: 150 } }, 'conta.iluminacaoPublicaReais'],
    ['histórico de 11 meses', { historicoDeConsumo: { mesMaisRecente: MES_ATUAL, kwh: Array(11).fill(400) } }, 'historicoDeConsumo.kwh'],
    ['mês acima do limite', { historicoDeConsumo: { mesMaisRecente: MES_ATUAL, kwh: [...Array(11).fill(400), 50_000] } }, 'historicoDeConsumo.kwh.11'],
    ['histórico zerado', { historicoDeConsumo: { mesMaisRecente: MES_ATUAL, kwh: Array(12).fill(0) } }, 'historicoDeConsumo.kwh'],
    ['histórico sem o mês', { historicoDeConsumo: { kwh: Array(12).fill(400) } }, 'historicoDeConsumo.mesMaisRecente'],
    ['mês em formato errado', { historicoDeConsumo: { mesMaisRecente: '11/2026', kwh: Array(12).fill(400) } }, 'historicoDeConsumo.mesMaisRecente'],
    ['mês no futuro', { historicoDeConsumo: { mesMaisRecente: '2999-01', kwh: Array(12).fill(400) } }, 'historicoDeConsumo.mesMaisRecente'],
    ['mês de mais de um ano atrás', { historicoDeConsumo: { mesMaisRecente: '2020-01', kwh: Array(12).fill(400) } }, 'historicoDeConsumo.mesMaisRecente'],
    ['histórico de janeiro a dezembro, no formato antigo', { consumoMensalKwh: Array(12).fill(400) }, 'consumoMensalKwh'],
    ['perfil desconhecido', { perfilDeConsumo: 'madrugada' }, 'perfilDeConsumo'],
    ['orientação desconhecida', { telhado: { orientacao: 'cima' } }, 'telhado.orientacao'],
    ['horas de sol desconhecidas', { telhado: { horasDeSol: 'muitas' } }, 'telhado.horasDeSol'],
    ['área zerada', { telhado: { areaM2: 0 } }, 'telhado.areaM2'],
    ['irradiação enviada pelo cliente', { telhado: { hsp: 6 } }, 'hsp'],
    ['protocolo em data inválida', { solarExistente: { protocoloEm: '07/01/2023' } }, 'solarExistente.protocoloEm'],
    ['protocolo no futuro', { solarExistente: { protocoloEm: '2999-01-01' } }, 'solarExistente.protocoloEm'],
    ['mês da conta no futuro', { conta: { valorReais: 300, consumoKwh: 300, mesReferencia: '2999-01' } }, 'conta.mesReferencia'],
    ['mês da conta fora do formato', { conta: { valorReais: 300, consumoKwh: 300, mesReferencia: '01/2026' } }, 'conta.mesReferencia'],
    ['aumento negativo', { aumentoPrevistoKwh: -10 }, 'aumentoPrevistoKwh'],
    ['pagamento desconhecido', { pagamentoPreferido: 'fiado' }, 'pagamentoPreferido'],
    ['PR enviado no body', { performanceRatio: 0.9 }, 'performanceRatio'],
  ])('%s → 400, sem gravar', async (_caso, extra, campo) => {
    const resposta = await enviar({ ...PEDIDO, ...extra });

    expect(resposta.status).toBe(400);
    expect(Object.keys(resposta.body.error.fields)).toContain(campo);
    expect(inserirSimulacao).not.toHaveBeenCalled();
  });

  it('sem consumo médio nem histórico → 400', async () => {
    const resposta = await enviar({ cep: PEDIDO.cep, tipoLigacao: PEDIDO.tipoLigacao });

    expect(resposta.status).toBe(400);
    expect(Object.keys(resposta.body.error.fields)).toContain('consumoMedioKwh');
  });
});

describe('conta de luz', () => {
  it('a conta real reproduz a tarifa efetiva, descontando a iluminação pública', async () => {
    // R$ 340 de conta, com R$ 20 de iluminação, em 300 kWh: R$ 1,0667/kWh.
    const simulacao = await simular({ conta: { valorReais: 340, consumoKwh: 300, iluminacaoPublicaReais: 20 } });

    expect(simulacao.premissas.tarifaComImpostos).toBeCloseTo(320 / 300, 3);
    expect(simulacao.premissas.origem.tributos).toBe('informado');
    expect(codigosDosAlertas(simulacao)).not.toContain('CONTA_FORA_DO_ESPERADO');
  });

  it('conta isenta de ICMS é aceita, com ICMS zero e nunca negativo', async () => {
    // TE + TUSD = R$ 0,81258; com só 4% de tributos na conta, R$ 0,84644/kWh, ou R$ 253,93 em 300 kWh.
    // 4% fica abaixo da média de PIS e COFINS (5,5%): o ICMS vira zero, e não −1,5%.
    const simulacao = await simular({ conta: { valorReais: 253.93, consumoKwh: 300 } });

    expect(simulacao.premissas.origem.tributos).toBe('informado');
    expect(simulacao.premissas.tributos.icms).toBe(0);
    expect(codigosDosAlertas(simulacao)).not.toContain('CONTA_FORA_DO_ESPERADO');
  });

  it('sem o mês da conta, a bandeira dela é a média: a tarifa efetiva continua reproduzida', async () => {
    vi.mocked(listarUltimasBandeiras).mockImplementation(async (ateMes) => bandeirasAte(ateMes, ['amarela', ...Array(11).fill('verde')]));

    const simulacao = await simular({ conta: { valorReais: 340, consumoKwh: 300, iluminacaoPublicaReais: 20 } });

    expect(simulacao.premissas.tarifaComImpostos).toBeCloseTo(320 / 300, 6);
  });

  it('conta de um mês com bandeira amarela: a bandeira sai antes da alíquota, e a projeção usa a média de 12 meses', async () => {
    // O mês da conta é o único com amarela nos 12 meses: média de R$ 0,01885 ÷ 12 = R$ 0,001571/kWh.
    vi.mocked(listarUltimasBandeiras).mockImplementation(async (ateMes) => bandeirasAte(ateMes, ['amarela', ...Array(11).fill('verde')]));

    const simulacao = await simular({
      conta: { valorReais: 340, consumoKwh: 300, iluminacaoPublicaReais: 20 }, historicoDeConsumo: { mesMaisRecente: MES_ATUAL, kwh: Array(12).fill(300) },
    });

    // A alíquota sai de TE + TUSD + amarela; a tarifa projetada troca a amarela pela média.
    const tarifaEfetiva = new Decimal(320).div(300);
    const esperada = tarifaEfetiva.times(new Decimal('0.81258').plus('0.001571')).div(new Decimal('0.81258').plus('0.01885'));
    expect(simulacao.premissas.tarifaSemImpostos.adicionalBandeira).toBe(0.001571);
    expect(simulacao.premissas.tarifaComImpostos).toBeCloseTo(esperada.toNumber(), 6);
    expect(simulacao.premissas.origem.tributos).toBe('informado');
  });

  it('o mês informado na própria conta tira a bandeira dela, mesmo sem o histórico de consumo', async () => {
    vi.mocked(listarUltimasBandeiras).mockImplementation(async (ateMes) => bandeirasAte(ateMes, ['amarela', ...Array(11).fill('verde')]));

    const comMes = await simular({ conta: { valorReais: 340, consumoKwh: 300, iluminacaoPublicaReais: 20, mesReferencia: MES_ATUAL } });
    const comHistorico = await simular({
      conta: { valorReais: 340, consumoKwh: 300, iluminacaoPublicaReais: 20 }, historicoDeConsumo: { mesMaisRecente: MES_ATUAL, kwh: Array(12).fill(300) },
    });

    // A mesma conta, com o mesmo mês: a amarela sai antes dos tributos nos dois caminhos.
    expect(comMes.premissas.tributos.icms).toBe(comHistorico.premissas.tributos.icms);
    expect(comMes.premissas.tarifaComImpostos).toBe(comHistorico.premissas.tarifaComImpostos);
  });

  it.each([
    ['muito acima da tarifa', { valorReais: 900, consumoKwh: 300 }],
    ['muito abaixo da tarifa', { valorReais: 60, consumoKwh: 300 }],
    ['iluminação que consome a conta inteira', { valorReais: 20, consumoKwh: 300, iluminacaoPublicaReais: 19 }],
  ])('conta absurda (%s): usa o imposto do estado e avisa', async (_caso, conta) => {
    const simulacao = await simular({ conta });

    expect(simulacao.premissas.tarifaComImpostos).toBe(1.062196);
    expect(simulacao.premissas.origem.tributos).toBe('estimado');
    expect(codigosDosAlertas(simulacao)).toContain('CONTA_FORA_DO_ESPERADO');
  });
});

describe('consumo', () => {
  it('12 meses iguais dão o mesmo resultado da média', async () => {
    const pelaMedia = await simular();
    const peloHistorico = await simular({ historicoDeConsumo: { mesMaisRecente: MES_ATUAL, kwh: Array(12).fill(400) } });

    expect(peloHistorico.dimensionamento).toEqual(pelaMedia.dimensionamento);
    expect(peloHistorico.indicadores).toEqual(pelaMedia.indicadores);
    expect(peloHistorico.premissas.origem.consumoMensal).toBe('informado');
  });

  it('o histórico na ordem da conta vira o consumo de cada mês do calendário, e a média vem dele', async () => {
    const kwh = [600, 600, 500, 400, 300, 300, 300, 300, 400, 400, 500, 610];
    const historicoDeConsumo = { mesMaisRecente: MES_ATUAL, kwh };

    const { body: { simulacao } } = await enviar({ cep: PEDIDO.cep, tipoLigacao: PEDIDO.tipoLigacao, historicoDeConsumo });

    // Soma de 5.210 kWh ÷ 12; a tela recebe com uma casa.
    expect(simulacao.pedido.consumoMedioKwh).toBe(434.2);
    const recuo = (mes: number) => (((Number(MES_ATUAL.slice(5, 7)) - mes) % 12) + 12) % 12;
    expect(simulacao.primeiroAno.map((mes: { mes: number; consumoKwh: number }) => mes.consumoKwh)).toEqual(simulacao.primeiroAno.map((mes: { mes: number }) => kwh[recuo(mes.mes)]));
    const { entrada } = vi.mocked(inserirSimulacao).mock.calls[0][0] as { entrada: { pedido: { historicoDeConsumo: { mesMaisRecente: string; kwh: unknown[] } } } };
    expect(entrada.pedido.historicoDeConsumo.mesMaisRecente).toBe(MES_ATUAL);
    expect(entrada.pedido.historicoDeConsumo.kwh.map(String)).toEqual(kwh.map(String));
  });

  it('converte a ordem da conta para janeiro a dezembro, passando pela virada do ano', () => {
    const kwh = [301, 302, 303, 304, 305, 306, 307, 308, 309, 310, 311, 312].map((valor) => new Decimal(valor));

    const porMes = deJaneiroADezembro({ mesMaisRecente: '2026-03', kwh }).map(Number);

    // Março é o mais recente (301); fevereiro, 302; janeiro, 303; dezembro do ano anterior, 304; e abril, o mais antigo, 312.
    expect(porMes).toEqual([303, 302, 301, 312, 311, 310, 309, 308, 307, 306, 305, 304]);
  });

  it('quem consome mais de dia economiza mais que quem consome à noite', async () => {
    const noite = await simular({ perfilDeConsumo: 'noite' });
    const dia = await simular({ perfilDeConsumo: 'dia' });

    expect(noite.premissas.simultaneidade).toBe(0.2);
    expect(dia.premissas.simultaneidade).toBe(0.45);
    expect(dia.indicadores.economiaPrimeiroAno).toBeGreaterThan(noite.indicadores.economiaPrimeiroAno);
    expect(dia.premissas.origem.simultaneidade).toBe('informado');
  });

  it('com o perfil informado, o aviso não lista mais o horário de consumo', async () => {
    const simulacao = await simular({ perfilDeConsumo: 'dia' });

    expect(simulacao.alertas).toContainEqual({
      codigo: 'PREMISSAS_ESTIMADAS',
      mensagem: 'Estimativa com valores típicos para os impostos da conta de luz, o consumo de cada mês e o telhado; com esses dados, o resultado fica mais preciso.',
    });
  });

  it('aumento soma ao consumo, aumenta o sistema e avisa com o percentual sobre o consumo de hoje', async () => {
    const simulacao = await simular({ aumentoPrevistoKwh: 60 });

    expect(simulacao.dimensionamento.numeroModulos).toBe(7);
    expect(simulacao.primeiroAno[0].consumoKwh).toBe(460);
    const aviso = simulacao.alertas.find(({ codigo }) => codigo === 'AUMENTO_DE_CONSUMO_PREVISTO');
    expect(aviso?.mensagem).toContain('15% acima do consumo de hoje');
    expect(aviso?.mensagem).toContain('vence em 60 meses');
  });

  it('aumento grande não é limitado: o sistema cobre o consumo futuro inteiro', async () => {
    const simulacao = await simular({ aumentoPrevistoKwh: 400 });

    // 800 kWh por mês pedem 12 módulos.
    expect(simulacao.dimensionamento.numeroModulos).toBe(12);
    expect(simulacao.coberturaAlcancada).toBeGreaterThanOrEqual(1);
    expect(codigosDosAlertas(simulacao)).toContain('AUMENTO_DE_CONSUMO_PREVISTO');
  });

  it('sem aumento previsto, não avisa', async () => {
    expect(codigosDosAlertas(await simular())).not.toContain('AUMENTO_DE_CONSUMO_PREVISTO');
  });

  it('o aviso do aumento chega ao visitante', async () => {
    const resposta = await enviar({ ...PEDIDO, aumentoPrevistoKwh: 60 });

    expect(codigosDosAlertas(resposta.body.simulacao)).toContain('AUMENTO_DE_CONSUMO_PREVISTO');
  });
});

describe('telhado', () => {
  it('voltado ao sul pede mais módulos, custa mais e demora mais a pagar', async () => {
    const norte = await simular({ telhado: { orientacao: 'norte' } });
    const sul = await simular({ telhado: { orientacao: 'sul' } });

    expect(sul.premissas.telhado.fator).toBe(0.72);
    expect(sul.premissas.hspMedio).toBeLessThan(norte.premissas.hspMedio);
    expect(sul.dimensionamento.numeroModulos).toBeGreaterThan(norte.dimensionamento.numeroModulos);
    expect(sul.investimentoEstimado.valor).toBeGreaterThan(norte.investimentoEstimado.valor);
    expect(sul.indicadores.paybackSimplesAnos).toBeGreaterThan(norte.indicadores.paybackSimplesAnos!);
    expect(sul.premissas.origem.telhado).toBe('informado');
  });

  it('área pequena limita os módulos, a geração cai e o resultado avisa', async () => {
    const livre = await simular();
    const limitado = await simular({ telhado: { areaM2: 6 } });

    expect(limitado.dimensionamento.numeroModulos).toBe(2);
    expect(limitado.coberturaAlcancada).toBeLessThan(livre.coberturaAlcancada);
    expect(codigosDosAlertas(limitado)).toContain('AREA_INSUFICIENTE');
  });

  it('menos de 4 horas de sol recomenda visita técnica', async () => {
    const simulacao = await simular({ telhado: { horasDeSol: 'menosDe4' } });

    expect(codigosDosAlertas(simulacao)).toContain('VISITA_TECNICA_RECOMENDADA');
    expect(simulacao.premissas.telhado.fator).toBe(0.65);
  });
});

describe('quem já tem solar', () => {
  // Lei 14.300, art. 26, § 2º, III: a potência acrescentada hoje sai da regra antiga, mesmo com o sistema antigo em GD I.
  it('o sistema novo entra na regra atual (GD II), seja qual for o protocolo do antigo, e o aviso explica', async () => {
    const semSolar = await simular();
    for (const protocoloEm of ['2022-06-01', '2023-01-07', '2023-01-08']) {
      const simulacao = await simular({ solarExistente: { protocoloEm } });

      expect(simulacao.premissas.regime).toBe('GD_II');
      expect(codigosDosAlertas(simulacao)).toContain('AMPLIACAO_NA_REGRA_ATUAL');
      expect(simulacao.indicadores.economiaPrimeiroAno).toBe(semSolar.indicadores.economiaPrimeiroAno);
    }
    expect(codigosDosAlertas(semSolar)).not.toContain('AMPLIACAO_NA_REGRA_ATUAL');
  });
});

describe('forma de pagamento preferida', () => {
  it('fica gravada para a equipe e não gera parcela no resultado', async () => {
    const resposta = await enviar({ ...PEDIDO, pagamentoPreferido: 'financiado' });

    const { entrada, resultado } = vi.mocked(inserirSimulacao).mock.calls[0][0] as { entrada: { pedido: Record<string, unknown> }; resultado: object };
    expect(entrada.pedido.pagamentoPreferido).toBe('financiado');
    expect(resultado).not.toHaveProperty('parcelaEstimada');
    expect(resposta.body.simulacao).not.toHaveProperty('parcelaEstimada');
  });
});

describe('respostas gravadas', () => {
  it('ficam na entrada da simulação, para o operador ver depois', async () => {
    await simular({ perfilDeConsumo: 'noite', telhado: { orientacao: 'leste', tipo: 'ceramica' } });

    const { entrada } = vi.mocked(inserirSimulacao).mock.calls[0][0] as { entrada: { pedido: Record<string, unknown> } };
    expect(entrada.pedido).toMatchObject({ perfilDeConsumo: 'noite', telhado: { orientacao: 'leste', tipo: 'ceramica' } });
  });
});

describe('regras do refinamento', () => {
  it('fator do telhado multiplica orientação, inclinação e sombra', () => {
    expect(fatorDoTelhado(undefined).toString()).toBe('1');
    expect(fatorDoTelhado({ orientacao: 'sul', inclinacao: 'muita', horasDeSol: 'de4a6' }).toString()).toBe(new Decimal('0.72').times('0.95').times('0.80').toString());
  });

  it('telhado plano conta a perda uma vez só, e a orientação não vale para superfície plana', () => {
    for (const telhado of [{ orientacao: 'plano', inclinacao: 'plano' }, { orientacao: 'plano' }, { inclinacao: 'plano' }, { orientacao: 'sul', inclinacao: 'plano' }, { orientacao: 'plano', inclinacao: 'muita' }] as const) {
      expect(fatorDoTelhado(telhado).toString()).toBe('0.9');
    }
    expect(fatorDoTelhado({ orientacao: 'plano', horasDeSol: 'de4a6' }).toString()).toBe(new Decimal('0.9').times('0.8').toString());
  });

  it('área: 2,8 m² por módulo, arredondando para baixo e com pelo menos um', () => {
    expect(modulosNaArea(undefined)).toBeUndefined();
    expect(modulosNaArea(new Decimal(28))).toBe(10);
    expect(modulosNaArea(new Decimal('5.5'))).toBe(1);
    expect(modulosNaArea(new Decimal(1))).toBe(1);
  });

  it('simultaneidade por subgrupo e perfil', () => {
    expect(simultaneidadeDoPedido('B1', undefined).toString()).toBe('0.3');
    expect(simultaneidadeDoPedido('B3', undefined).toString()).toBe('0.4');
    expect(simultaneidadeDoPedido('B3', 'dia').toString()).toBe('0.55');
  });

  it('consumo com aumento soma a cada mês', () => {
    const consumo = consumoDoPedido(new Decimal(400), { aumentoPrevistoKwh: new Decimal(50) });
    expect(consumo).toHaveLength(12);
    expect(consumo[0].toNumber()).toBe(450);
  });

  it('alíquota da conta: 1 − tarifa sem impostos ÷ tarifa efetiva, dentro das faixas', () => {
    const conta = { valorReais: new Decimal(100), consumoKwh: new Decimal(100) };
    const minimo = new Decimal(30);
    expect(aliquotaDaConta(conta, new Decimal('0.8'), new Decimal(1), minimo)?.toNumber()).toBe(0.2);
    expect(aliquotaDaConta(undefined, new Decimal('0.8'), new Decimal(1), minimo)).toBeNull();
    // 5%: conta isenta de ICMS, só com PIS e COFINS. Aceita. 2% já é abaixo do mínimo de 3%.
    expect(aliquotaDaConta(conta, new Decimal('0.95'), new Decimal(1), minimo)?.toNumber()).toBe(0.05);
    expect(aliquotaDaConta(conta, new Decimal('0.98'), new Decimal(1), minimo)).toBeNull();
  });

  it('conta abaixo do mínimo da ligação: divide pelo mínimo, que é o que a distribuidora cobra', () => {
    // R$ 24 por 20 kWh num monofásico (mínimo 30): a tarifa efetiva é R$ 0,80, e não R$ 1,20.
    const conta = { valorReais: new Decimal(24), consumoKwh: new Decimal(20) };
    expect(aliquotaDaConta(conta, new Decimal('0.64'), new Decimal('0.8'), new Decimal(30))?.toNumber()).toBe(0.2);
  });

});
