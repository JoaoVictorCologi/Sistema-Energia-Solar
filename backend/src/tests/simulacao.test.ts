import { Decimal } from 'decimal.js';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarApp } from '../app.ts';
import { buscarCodigoIbgeDoCep, salvarCepNoCache } from '../repositories/cepRepository.ts';
import { buscarConfiguracaoComercial } from '../repositories/configuracoesRepository.ts';
import { listarDistribuidorasDaUf, listarDistribuidorasDoMunicipio } from '../repositories/distribuidorasRepository.ts';
import { listarUltimasBandeiras } from '../repositories/bandeirasRepository.ts';
import { buscarKitPadrao, listarItensDoKit } from '../repositories/kitsRepository.ts';
import { buscarUltimoIndicador } from '../repositories/indicadoresRepository.ts';
import { buscarIrradiacaoDoMunicipio } from '../repositories/irradiacaoRepository.ts';
import { buscarMunicipio } from '../repositories/municipiosRepository.ts';
import { inserirSimulacao } from '../repositories/simulacoesRepository.ts';
import { buscarTarifaVigente, buscarUltimaTarifaComFioB, listarCnpjsComTarifaDesde } from '../repositories/tarifasRepository.ts';
import { fioBNaConta, type SimulacaoFormatada } from '../services/simulacaoFormato.ts';
import { simularEconomia } from '../services/simulacaoService.ts';
import { hojeEmSaoPaulo } from '../utils/datas.ts';
import type { NomeDaBandeira } from '../tipos/tabelas.ts';
import { CONFIGURACAO_INICIAL } from './apoio/comercialDeTeste.ts';
import { bandeirasAte, mesesVerdes } from './apoio/bandeirasDeTeste.ts';
import { ITENS_DO_KIT_DE_TESTE, KIT_PADRAO_DE_TESTE } from './apoio/kitDeTeste.ts';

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

// Dados reais: Mococa-SP no Atlas, tarifa B1 da CPFL Santa Cruz (22/04/2026), IPCA 12 meses e Selic de 11/2026.
const MOCOCA = { codigoIbge: 3530508, nome: 'Mococa', uf: 'SP' };
const SAO_PAULO = { codigoIbge: 3550308, nome: 'São Paulo', uf: 'SP' };
const RIO = { codigoIbge: 3304557, nome: 'Rio de Janeiro', uf: 'RJ' };
const BOA_VIAGEM = { codigoIbge: 2302404, nome: 'Boa Viagem', uf: 'CE' };
const MUNICIPIOS = [MOCOCA, SAO_PAULO, RIO, BOA_VIAGEM];
const SANTA_CRUZ = { id: 1, cnpj: '53859112000169', sigla: 'CPFL Santa Cruz', conjuntos: 1, sugerida: true };
const ELETROPAULO = { id: 48, cnpj: '61695227000193', sigla: 'ELETROPAULO', conjuntos: 111, sugerida: true };
const CERIS = { id: 50, cnpj: '57384943000182', sigla: 'CERIS', conjuntos: 1, sugerida: false };
const LIGHT = { id: 60, cnpj: '60444437000146', sigla: 'LIGHT SESA', conjuntos: 30, sugerida: true };
const ENEL_CE = { id: 70, cnpj: '07047251000170', sigla: 'ENEL CE' };
const VINCULOS: Record<number, (typeof SANTA_CRUZ)[]> = { 3530508: [SANTA_CRUZ], 3550308: [ELETROPAULO, CERIS], 3304557: [LIGHT], 2302404: [] };
const HSP_MOCOCA = ['5.099', '5.569', '5.31', '5.47', '5', '4.881', '5.072', '5.76', '5.326', '5.407', '5.252', '5.251'];
const TARIFA_B1 = {
  id: 41, subgrupo: 'B1', modalidade: 'Convencional', classe: 'Residencial', subclasse: 'Residencial',
  te: new Decimal('0.25219'), tusd: new Decimal('0.56039'), fioB: new Decimal('0.272853'), inicioVigencia: '2026-04-22', fimVigencia: '2027-04-21',
};
const PEDIDO = { cep: '13730-250', tipoLigacao: 'monofasico', consumoMedioKwh: 400 };
const CEP_DO_MUNICIPIO: Record<string, number> = { '13730250': 3530508, '01310100': 3550308, '20040002': 3304557, '63874128': 2302404 };

function respostaJson(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
}

// Qualquer chamada externa falha: prova que a simulação com CEP em cache só lê o banco (ANEEL "desligada").
const internetDesligada = vi.fn(async () => { throw new TypeError('fetch failed'); });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', internetDesligada);
  vi.mocked(buscarCodigoIbgeDoCep).mockImplementation(async (cep) => CEP_DO_MUNICIPIO[cep]);
  vi.mocked(buscarMunicipio).mockImplementation(async (codigo) => MUNICIPIOS.find((municipio) => municipio.codigoIbge === codigo));
  vi.mocked(listarDistribuidorasDoMunicipio).mockImplementation(async (codigo) => VINCULOS[codigo] ?? []);
  vi.mocked(listarDistribuidorasDaUf).mockResolvedValue([ENEL_CE]);
  vi.mocked(listarCnpjsComTarifaDesde).mockResolvedValue(new Set([SANTA_CRUZ, ELETROPAULO, CERIS, LIGHT, ENEL_CE].map((item) => item.cnpj)));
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

const simular = (corpo: object) => request(criarApp()).post('/api/simulacoes').send(corpo);
// O resultado completo, gravado para a área restrita; a resposta ao visitante é um resumo dele.
const gravada = () => vi.mocked(inserirSimulacao).mock.calls.at(-1)![0].resultado as SimulacaoFormatada;
const codigosDosAlertas = () => gravada().alertas.map((alerta) => alerta.codigo);

describe('GET /api/cep/:cep', () => {
  it('CEP com formato inválido → 400', async () => {
    const resposta = await request(criarApp()).get('/api/cep/1373-25');

    expect(resposta.status).toBe(400);
    expect(resposta.body.error.fields).toEqual({ cep: 'Informe o CEP com 8 números.' });
  });

  it('CEP em cache responde sem consultar o ViaCEP; com uma distribuidora, a escolha é automática', async () => {
    const resposta = await request(criarApp()).get('/api/cep/13730-250');

    expect(resposta.body).toEqual({
      cep: '13730250', cidade: 'Mococa', uf: 'SP', atendido: true,
      distribuidoras: [{ cnpj: SANTA_CRUZ.cnpj, sigla: 'CPFL Santa Cruz', sugerida: false }], escolhaNecessaria: false,
    });
    expect(internetDesligada).not.toHaveBeenCalled();
  });

  it('município com mais de uma distribuidora pede a escolha e marca a sugerida', async () => {
    const resposta = await request(criarApp()).get('/api/cep/01310-100');

    expect(resposta.body.escolhaNecessaria).toBe(true);
    expect(resposta.body.distribuidoras).toEqual([
      { cnpj: ELETROPAULO.cnpj, sigla: 'ELETROPAULO', sugerida: true },
      { cnpj: CERIS.cnpj, sigla: 'CERIS', sugerida: false },
    ]);
  });

  it('município sem vínculo na ANEEL oferece as distribuidoras da UF', async () => {
    const resposta = await request(criarApp()).get('/api/cep/63874-128');

    expect(listarDistribuidorasDaUf).toHaveBeenCalledWith('CE');
    expect(resposta.body).toMatchObject({ atendido: true, distribuidoras: [{ cnpj: ENEL_CE.cnpj, sigla: 'ENEL CE', sugerida: false }] });
  });

  it('distribuidora sem tarifa recente não aparece na escolha', async () => {
    vi.mocked(listarCnpjsComTarifaDesde).mockResolvedValue(new Set([ELETROPAULO.cnpj]));

    const resposta = await request(criarApp()).get('/api/cep/01310-100');

    expect(resposta.body).toMatchObject({ escolhaNecessaria: false, distribuidoras: [{ cnpj: ELETROPAULO.cnpj, sugerida: false }] });
  });

  it('CEP novo de qualquer UF consulta o ViaCEP e entra no cache', async () => {
    vi.mocked(buscarCodigoIbgeDoCep).mockResolvedValue(undefined);
    const fetch = vi.fn().mockResolvedValue(respostaJson({ localidade: 'Rio de Janeiro', uf: 'RJ', ibge: '3304557' }));
    vi.stubGlobal('fetch', fetch);

    const resposta = await request(criarApp()).get('/api/cep/20040-002');

    expect(fetch.mock.calls[0][0]).toBe('https://viacep.com.br/ws/20040002/json/');
    expect(resposta.body).toMatchObject({ cidade: 'Rio de Janeiro', uf: 'RJ', atendido: true });
    expect(salvarCepNoCache).toHaveBeenCalledWith('20040002', 3304557);
  });

  it('município que não está no banco não é atendido e não entra no cache', async () => {
    vi.mocked(buscarCodigoIbgeDoCep).mockResolvedValue(undefined);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respostaJson({ localidade: 'Município Novo', uf: 'MT', ibge: '5199999' })));

    const resposta = await request(criarApp()).get('/api/cep/78000-000');

    expect(resposta.body).toMatchObject({ cidade: 'Município Novo', atendido: false, distribuidoras: [] });
    expect(salvarCepNoCache).not.toHaveBeenCalled();
  });

  it('CEP inexistente → 404', async () => {
    vi.mocked(buscarCodigoIbgeDoCep).mockResolvedValue(undefined);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respostaJson({ erro: 'true' })));

    const resposta = await request(criarApp()).get('/api/cep/99999-999');

    expect(resposta.status).toBe(404);
    expect(resposta.body.error.code).toBe('CEP_NAO_ENCONTRADO');
  });

  it('ViaCEP fora do ar → 503 com mensagem amigável, depois de 2 tentativas', async () => {
    vi.mocked(buscarCodigoIbgeDoCep).mockResolvedValue(undefined);

    const resposta = await request(criarApp()).get('/api/cep/13730-250');

    expect(resposta.status).toBe(503);
    expect(resposta.body.error).toEqual({ code: 'CEP_INDISPONIVEL', message: 'Não foi possível consultar o CEP agora. Tente de novo em instantes.' });
    expect(internetDesligada).toHaveBeenCalledTimes(2);
  });
});

describe('POST /api/simulacoes', () => {
  it('simula pela tarifa, irradiação e indicadores do banco, sem chamar a ANEEL, e grava a simulação', async () => {
    const resposta = await simular(PEDIDO);

    expect(resposta.status).toBe(201);
    const { simulacao } = resposta.body;
    expect(simulacao.codigo).toBe('a1f811c5-cd03-45d1-b9aa-f107b9eefb47');
    expect(simulacao.dimensionamento).toEqual({ numeroModulos: 6, kwpInstalado: 3.3 });
    expect(gravada().dimensionamento).toEqual({ numeroModulos: 6, potenciaModuloW: 550, kwpInstalado: 3.3, inversorKw: 3 });
    expect(simulacao.investimentoEstimado.valor).toBe(13200);
    expect(simulacao.primeiroAno).toHaveLength(12);
    expect(simulacao.resumoAnual).toHaveLength(25);
    expect(gravada().premissas).toMatchObject({ distribuidora: 'CPFL Santa Cruz', tarifaComImpostos: 1.062196, reajusteAnual: 0.0458, taxaDesconto: 0.1375 });
    expect(simulacao.indicadores.economiaMensalMedia).toBeGreaterThan(300);
    expect(internetDesligada).not.toHaveBeenCalled();
    expect(inserirSimulacao).toHaveBeenCalledWith(expect.objectContaining({
      cep: '13730250', codigo_ibge: 3530508, tarifa_id: 41, irradiacao_id: 7, versao_parametros: expect.any(String),
    }));
    const { entrada } = vi.mocked(inserirSimulacao).mock.calls[0][0] as { entrada: { pedido: { distribuidora: unknown } } };
    expect(entrada.pedido.distribuidora).toEqual({ cnpj: SANTA_CRUZ.cnpj, sigla: 'CPFL Santa Cruz' });
  });

  describe('aviso de premissas estimadas', () => {
    it('na simulação rápida, lista tudo o que o cliente pode informar', async () => {
      const resposta = await simular(PEDIDO);

      expect(gravada().alertas).toContainEqual({
        codigo: 'PREMISSAS_ESTIMADAS',
        mensagem: 'Estimativa com valores típicos para os impostos da conta de luz, o consumo de cada mês, o horário de consumo e o telhado; com esses dados, o resultado fica mais preciso.',
      });
    });

    it('com tudo informado pelo cliente, não avisa', async () => {
      const resposta = await simular({
        ...PEDIDO, conta: { valorReais: 450, consumoKwh: 400, iluminacaoPublicaReais: 25 }, historicoDeConsumo: { mesMaisRecente: hojeEmSaoPaulo(new Date()).slice(0, 7), kwh: Array(12).fill(400) },
        perfilDeConsumo: 'noite', telhado: { horasDeSol: 'diaTodo', orientacao: 'norte' },
      });

      expect(resposta.status).toBe(201);
      expect(codigosDosAlertas()).not.toContain('PREMISSAS_ESTIMADAS');
    });
  });

  it('busca a tarifa pelo CNPJ e pelo subgrupo pedido, e o B3 paga o ICMS geral, sem a faixa residencial', async () => {
    const resposta = await simular({ ...PEDIDO, subgrupo: 'B3', consumoMedioKwh: 150 });

    expect(buscarTarifaVigente).toHaveBeenCalledWith(expect.objectContaining({ cnpj: SANTA_CRUZ.cnpj, subgrupo: 'B3', classe: 'Não se aplica', subclasse: 'Não se aplica' }));
    // Em SP, os 12% até 200 kWh são da residência: o comércio paga 18%.
    expect(gravada().premissas.tributos.icms).toBe(0.18);
    expect(gravada().premissas.simultaneidade).toBe(0.4);
  });

  it('usa o ICMS da UF do município (RJ: 22% acima de 300 kWh)', async () => {
    const resposta = await simular({ ...PEDIDO, cep: '20040-002' });

    expect(resposta.status).toBe(201);
    expect(gravada().premissas).toMatchObject({ distribuidora: 'LIGHT SESA', tributos: { icms: 0.22 } });
  });

  it('com mais de uma distribuidora, sem escolha → 400 DISTRIBUIDORA_OBRIGATORIA', async () => {
    const resposta = await simular({ ...PEDIDO, cep: '01310-100' });

    expect(resposta.status).toBe(400);
    expect(resposta.body.error.code).toBe('DISTRIBUIDORA_OBRIGATORIA');
    expect(resposta.body.error.fields).toEqual({ distribuidora: 'Escolha uma das distribuidoras do município.' });
    expect(inserirSimulacao).not.toHaveBeenCalled();
  });

  it('com a escolha do cliente, usa a tarifa dessa distribuidora', async () => {
    const resposta = await simular({ ...PEDIDO, cep: '01310-100', distribuidora: CERIS.cnpj });

    expect(resposta.status).toBe(201);
    expect(buscarTarifaVigente).toHaveBeenCalledWith(expect.objectContaining({ cnpj: CERIS.cnpj }));
    expect(gravada().premissas.distribuidora).toBe('CERIS');
  });

  it('distribuidora que não atende o município → 400 DISTRIBUIDORA_INVALIDA', async () => {
    const resposta = await simular({ ...PEDIDO, distribuidora: ELETROPAULO.cnpj });

    expect(resposta.status).toBe(400);
    expect(resposta.body.error.code).toBe('DISTRIBUIDORA_INVALIDA');
  });

  it('sem Fio B publicado na vigência atual, usa o último, corrigido pela variação da TUSD, e avisa', async () => {
    vi.mocked(buscarTarifaVigente).mockResolvedValue({ ...TARIFA_B1, fioB: null });
    vi.mocked(buscarUltimaTarifaComFioB).mockResolvedValue({ ...TARIFA_B1, id: 30, tusd: new Decimal('0.5'), fioB: new Decimal('0.2'), inicioVigencia: '2023-11-22', fimVigencia: '2024-11-21' });

    const resposta = await simular(PEDIDO);

    // 0,20 × 0,56039 ÷ 0,50 = 0,224156.
    expect(gravada().premissas.tarifaSemImpostos.fioB).toBe(0.224156);
    expect(gravada().alertas).toContainEqual(expect.objectContaining({ codigo: 'FIO_B_DA_VIGENCIA_ANTERIOR', mensagem: expect.stringContaining('2023-11-22') }));
  });

  it.each([
    ['CEP com formato inválido', { ...PEDIDO, cep: '1373' }, 'cep'],
    ['consumo negativo', { ...PEDIDO, consumoMedioKwh: -10 }, 'consumoMedioKwh'],
    ['consumo acima de 20.000 kWh', { ...PEDIDO, consumoMedioKwh: 20_001 }, 'consumoMedioKwh'],
    ['tipo de ligação desconhecido', { ...PEDIDO, tipoLigacao: 'quadrifasico' }, 'tipoLigacao'],
    ['distribuidora que não é CNPJ', { ...PEDIDO, distribuidora: 'CPFL' }, 'distribuidora'],
    ['investimento enviado pelo visitante', { ...PEDIDO, investimento: 1 }, 'investimento'],
  ])('%s → 400', async (_caso, corpo, campo) => {
    const resposta = await simular(corpo);

    expect(resposta.status).toBe(400);
    expect(Object.keys(resposta.body.error.fields)).toContain(campo);
    expect(inserirSimulacao).not.toHaveBeenCalled();
  });

  it('município sem nenhuma distribuidora com tarifa → "região ainda não atendida"', async () => {
    vi.mocked(listarCnpjsComTarifaDesde).mockResolvedValue(new Set());

    const resposta = await simular(PEDIDO);

    expect(resposta.status).toBe(422);
    expect(resposta.body.error.code).toBe('REGIAO_NAO_ATENDIDA');
  });

  it('ViaCEP fora do ar → 503 com mensagem amigável', async () => {
    vi.mocked(buscarCodigoIbgeDoCep).mockResolvedValue(undefined);

    const resposta = await simular(PEDIDO);

    expect(resposta.status).toBe(503);
    expect(resposta.body.error.code).toBe('CEP_INDISPONIVEL');
  });

  it('sem tarifa, ou sem Fio B em nenhuma vigência, no banco → 503, sem gravar', async () => {
    vi.mocked(buscarTarifaVigente).mockResolvedValue({ ...TARIFA_B1, fioB: null });
    vi.mocked(buscarUltimaTarifaComFioB).mockResolvedValue(undefined);

    const resposta = await simular(PEDIDO);

    expect(resposta.status).toBe(503);
    expect(resposta.body.error.code).toBe('SIMULACAO_INDISPONIVEL');
    expect(inserirSimulacao).not.toHaveBeenCalled();
  });

  it('31ª simulação no minuto → 429', async () => {
    const app = criarApp();
    for (let vez = 0; vez < 30; vez++) await request(app).post('/api/simulacoes').send(PEDIDO).expect(201);

    const resposta = await request(app).post('/api/simulacoes').send(PEDIDO);

    expect(resposta.status).toBe(429);
    expect(resposta.body.error.code).toBe('MUITAS_REQUISICOES');
  });

  it('responde em menos de 300 ms', async () => {
    const app = criarApp();
    await request(app).post('/api/simulacoes').send(PEDIDO);
    const inicio = performance.now();

    await request(app).post('/api/simulacoes').send(PEDIDO).expect(201);

    expect(performance.now() - inicio).toBeLessThan(300);
  });
});

describe('simularEconomia', () => {
  const pedido = { cep: '13730250', tipoLigacao: 'monofasico' as const, subgrupo: 'B1' as const, consumoMedioKwh: new Decimal(400) };

  it('a conexão prevista é o mês seguinte, em São Paulo', async () => {
    // 01/01/2027 às 01:00 em UTC ainda é 31/12/2026 em São Paulo.
    const simulacao = await simularEconomia(pedido, new Date('2027-01-01T01:00:00Z'));

    expect(gravada().premissas.inicio).toEqual({ ano: 2027, mes: 1 });
    expect(simulacao.primeiroAno[0]).toMatchObject({ anoCivil: 2027, mes: 1 });
  });

  it('avisa quando a vigência da tarifa já venceu e a nova não foi importada', async () => {
    const simulacao = await simularEconomia(pedido, new Date('2027-05-10T12:00:00Z'));

    expect(codigosDosAlertas()).toContain('TARIFA_DESATUALIZADA');
    expect(simulacao.fioB).toMatchObject({ valorPublicado: false, cobrancaPorKwhCompensado: null, mediaMensalNoPrimeiroAno: null });
  });
});

describe('resposta ao visitante', () => {
  it('traz só o que interessa ao cliente; premissas e indicadores financeiros ficam gravados para a área restrita', async () => {
    const { body: { simulacao } } = await simular(PEDIDO);

    expect(Object.keys(simulacao).sort()).toEqual([
      'alertas', 'bandeira', 'coberturaAlcancada', 'codigo', 'dimensionamento', 'fioB', 'indicadores', 'investimentoEstimado', 'local', 'pedido', 'primeiroAno', 'resumoAnual',
    ]);
    expect(Object.keys(simulacao.indicadores).sort()).toEqual(['economiaMensalMedia', 'economiaPrimeiroAno', 'economiaTotal', 'paybackSimplesAnos']);
    expect(Object.keys(simulacao.resumoAnual[0]).sort()).toEqual(['ano', 'economia', 'fluxoAcumulado']);
    expect(gravada().premissas.tarifaComImpostos).toBe(1.062196);
    expect(gravada().indicadores).toHaveProperty('tir');
  });

  it('deixa de fora os alertas técnicos e o de premissas estimadas, que ficam gravados', async () => {
    // Só um inversor de 2 kW para os 3,3 kWp: razão 1,65, com os avisos de razão e de ceifamento.
    const [modulo, inversor] = ITENS_DO_KIT_DE_TESTE;
    vi.mocked(listarItensDoKit).mockResolvedValue([modulo, { ...inversor, equipamento: { ...inversor.equipamento, potenciaW: new Decimal(2000) } }]);

    const { body: { simulacao } } = await simular(PEDIDO);

    expect(codigosDosAlertas()).toEqual(expect.arrayContaining(['RAZAO_CC_CA_FORA_DA_FAIXA', 'CEIFAMENTO', 'PREMISSAS_ESTIMADAS']));
    const publicos = simulacao.alertas.map((alerta: { codigo: string }) => alerta.codigo);
    expect(publicos).not.toContain('RAZAO_CC_CA_FORA_DA_FAIXA');
    expect(publicos).not.toContain('CEIFAMENTO');
    expect(publicos).not.toContain('PREMISSAS_ESTIMADAS');
  });

  it('trifásico de consumo baixo: a cobertura fica abaixo de 100%, e o visitante recebe o motivo', async () => {
    const { body: { simulacao } } = await simular({ ...PEDIDO, tipoLigacao: 'trifasico', consumoMedioKwh: 300 });

    expect(simulacao.coberturaAlcancada).toBeLessThan(1);
    expect(simulacao.alertas.map((alerta: { codigo: string }) => alerta.codigo)).toContain('LIMITADO_PELO_MINIMO');
    // A sobra do arredondamento vence como crédito: a equipe vê, o visitante não.
    expect(codigosDosAlertas()).toContain('CREDITOS_VENCIDOS');
    expect(simulacao.alertas.map((alerta: { codigo: string }) => alerta.codigo)).not.toContain('CREDITOS_VENCIDOS');
  });

  it('consumo grande demais para microgeração: o visitante recebe o aviso', async () => {
    const { body: { simulacao } } = await simular({ ...PEDIDO, tipoLigacao: 'trifasico', consumoMedioKwh: 20000 });

    expect(simulacao.alertas.map((alerta: { codigo: string }) => alerta.codigo)).toContain('ACIMA_DA_MICROGERACAO');
  });

  it('Fio B estimado a partir de uma vigência anterior: explica o percentual, sem mostrar valor', async () => {
    vi.mocked(buscarTarifaVigente).mockResolvedValue({ ...TARIFA_B1, fioB: null });
    vi.mocked(buscarUltimaTarifaComFioB).mockResolvedValue({ ...TARIFA_B1, id: 30, tusd: new Decimal('0.5'), fioB: new Decimal('0.2'), inicioVigencia: '2023-11-22', fimVigencia: '2024-11-21' });

    const { body: { simulacao } } = await simular(PEDIDO);

    expect(simulacao.fioB).toMatchObject({ distribuidora: 'CPFL Santa Cruz', valorPublicado: false, cobrancaPorKwhCompensado: null, mediaMensalNoPrimeiroAno: null });
    expect(simulacao.fioB.percentual).toBeGreaterThan(0);
  });

  it('quem já tem sistema na regra antiga vê o Fio B do sistema novo e o aviso da regra atual', async () => {
    const { body: { simulacao } } = await simular({ ...PEDIDO, solarExistente: { protocoloEm: '2022-06-01' } });

    expect(simulacao.fioB.percentual).toBeGreaterThan(0);
    expect(simulacao.alertas.map((alerta: { codigo: string }) => alerta.codigo)).toContain('AMPLIACAO_NA_REGRA_ATUAL');
    expect(simulacao.local).toEqual({ cidade: 'Mococa', uf: 'SP', distribuidora: 'CPFL Santa Cruz' });
  });
});

describe('Fio B da região', () => {
  const pedido = { cep: '13730250', tipoLigacao: 'monofasico' as const, subgrupo: 'B1' as const, consumoMedioKwh: new Decimal(400) };

  it('com o Fio B publicado para a tarifa vigente, mostra o percentual do ano, a transição e o valor na região', async () => {
    // Em 20/11/2026, a conexão prevista é dezembro de 2026: Fio B a 60%.
    const simulacao = await simularEconomia(pedido, new Date('2026-11-20T15:00:00Z'));

    expect(simulacao.fioB).toMatchObject({
      distribuidora: 'CPFL Santa Cruz', ano: 2026, percentual: 0.6, valorPublicado: true,
      proximosAnos: [{ ano: 2027, percentual: 0.75 }, { ano: 2028, percentual: 0.9 }, { ano: 2029, percentual: 1 }],
    });
    // O primeiro ano vai de dezembro de 2026 a novembro de 2027: 1 mês a 60% e 11 a 75% de R$ 0,272853, com ICMS (18%),
    // PIS e COFINS por dentro (÷ 0,765). Por kWh compensado, a média fica entre os dois e perto dos 75%.
    const cobranca = simulacao.fioB!.cobrancaPorKwhCompensado!;
    expect(cobranca).toBeGreaterThan((0.6 * 0.272853) / 0.765);
    expect(cobranca).toBeLessThan((0.75 * 0.272853) / 0.765);
    expect(cobranca).toBeGreaterThan((0.735 * 0.272853) / 0.765);
    expect(simulacao.fioB?.mediaMensalNoPrimeiroAno).toBeGreaterThan(0);
  });

  it('conta no piso com sobra de arredondamento ainda é piso: o Fio B não entra', () => {
    // A divisão que limita a compensação pode deixar a fatura 5e-18 acima do custo de disponibilidade.
    const piso = new Decimal('98.0392156862745098');
    const parcelaFioB = new Decimal('30.79');

    expect(fioBNaConta({ faturaComSolar: piso.plus('5e-18'), parcelaFioB }, piso).toString()).toBe('0');
    expect(fioBNaConta({ faturaComSolar: piso, parcelaFioB }, piso).toString()).toBe('0');
    expect(fioBNaConta({ faturaComSolar: piso.plus('0.01'), parcelaFioB }, piso).toString()).toBe('30.79');
  });

  it('no mês em que a conta fica no mínimo da ligação, o Fio B não entra na média mensal', async () => {
    const agora = new Date('2026-11-20T15:00:00Z');
    const mono = await simularEconomia(pedido, agora);
    const tri = await simularEconomia({ ...pedido, tipoLigacao: 'trifasico' }, agora);

    // Com 400 kWh, o trifásico (mínimo de 100 kWh), dimensionado pelo que a conta compensa, fica no mínimo nos 12 meses:
    // o Fio B não aparece na conta. No monofásico, aparece todo mês.
    expect(tri.fioB!.mediaMensalNoPrimeiroAno).toBe(0);
    expect(mono.fioB!.mediaMensalNoPrimeiroAno!).toBeGreaterThan(0);
  });
});

describe('bandeira tarifária', () => {
  const pedido = { cep: '13730250', tipoLigacao: 'monofasico' as const, subgrupo: 'B1' as const, consumoMedioKwh: new Decimal(400) };
  const AGORA = new Date('2026-11-20T15:00:00Z');
  // Do mês atual para trás, como em 2026: 6 meses de amarela e 6 de verde, média de R$ 0,009425/kWh sem impostos.
  const ANO_COM_AMARELA: NomeDaBandeira[] = ['verde', 'verde', 'amarela', 'amarela', 'amarela', 'amarela', 'amarela', 'verde', 'verde', 'verde', 'verde', 'amarela'];
  const comAmarela = () => vi.mocked(listarUltimasBandeiras).mockImplementation(async (ateMes) => bandeirasAte(ateMes, ANO_COM_AMARELA));
  const codigos = (alertas: { codigo: string }[]) => alertas.map(({ codigo }) => codigo);

  it('soma à tarifa a média dos últimos 12 meses até o mês atual, no fuso de São Paulo', async () => {
    comAmarela();

    await simularEconomia(pedido, AGORA);

    expect(listarUltimasBandeiras).toHaveBeenCalledWith('2026-11', 12);
    expect(gravada().premissas.tarifaSemImpostos.adicionalBandeira).toBe(0.009425);
    // (TE + TUSD + adicional) com ICMS (18%), PIS e COFINS por dentro: ÷ 0,765.
    expect(gravada().premissas.tarifaComImpostos).toBeCloseTo((0.81258 + 0.009425) / 0.765, 6);
  });

  it('a bandeira encarece a conta sem solar, e a economia cresce', async () => {
    const comVerde = await simularEconomia(pedido, AGORA);
    comAmarela();

    const comBandeira = await simularEconomia(pedido, AGORA);

    expect(comBandeira.indicadores.economiaPrimeiroAno).toBeGreaterThan(comVerde.indicadores.economiaPrimeiroAno);
  });

  it('mostra ao visitante os meses, a média por kWh com impostos e quanto ela pesa hoje na conta sem solar', async () => {
    comAmarela();

    const simulacao = await simularEconomia(pedido, AGORA);

    // R$ 0,009425 ÷ 0,765 = R$ 0,01232/kWh; em 400 kWh, R$ 4,93 por mês.
    expect(simulacao.bandeira).toMatchObject({ maisRecente: { mes: '2026-11', nome: 'verde' }, adicionalMedioPorKwh: 0.01232, mediaMensalSemSolar: 4.93 });
    expect(simulacao.bandeira?.ultimosMeses).toHaveLength(12);
    expect(simulacao.bandeira?.ultimosMeses[0]).toEqual({ mes: '2025-12', nome: 'amarela' });
    expect(simulacao.bandeira?.ultimosMeses.at(-1)).toEqual({ mes: '2026-11', nome: 'verde' });
  });

  it('o peso da bandeira na conta sem solar usa o consumo faturado, com o aumento previsto', async () => {
    comAmarela();

    const simulacao = await simularEconomia({ ...pedido, aumentoPrevistoKwh: new Decimal(200) }, AGORA);

    // 400 + 200 = 600 kWh × R$ 0,01232 = R$ 7,39 por mês.
    expect(simulacao.bandeira?.mediaMensalSemSolar).toBe(7.39);
  });

  it('bandeira verde em todos os meses não muda o resultado', async () => {
    const comVerde = await simularEconomia(pedido, AGORA);
    vi.mocked(listarUltimasBandeiras).mockResolvedValue([]);

    const semHistorico = await simularEconomia(pedido, AGORA);

    expect(comVerde.indicadores).toEqual(semHistorico.indicadores);
    expect(comVerde.bandeira).toMatchObject({ adicionalMedioPorKwh: 0, mediaMensalSemSolar: 0 });
  });

  it('sem histórico: considera bandeira verde, não mostra o bloco ao visitante e avisa só a equipe', async () => {
    vi.mocked(listarUltimasBandeiras).mockResolvedValue([]);

    const simulacao = await simularEconomia(pedido, AGORA);

    expect(simulacao.bandeira).toBeNull();
    expect(gravada().premissas.tarifaSemImpostos.adicionalBandeira).toBe(0);
    expect(codigos(gravada().alertas)).toContain('BANDEIRAS_DESATUALIZADAS');
    expect(codigos(simulacao.alertas)).not.toContain('BANDEIRAS_DESATUALIZADAS');
  });

  it('histórico parado há meses: avisa a equipe com o último mês importado', async () => {
    vi.mocked(listarUltimasBandeiras).mockImplementation(async () => bandeirasAte('2026-08', ANO_COM_AMARELA));

    await simularEconomia(pedido, AGORA);

    expect(gravada().alertas.find(({ codigo }) => codigo === 'BANDEIRAS_DESATUALIZADAS')?.mensagem).toContain('2026-08');
  });

  it('no começo do mês, a bandeira ainda não importada não gera aviso', async () => {
    vi.mocked(listarUltimasBandeiras).mockImplementation(async () => bandeirasAte('2026-10', ANO_COM_AMARELA));

    await simularEconomia(pedido, new Date('2026-11-01T10:00:00Z'));

    expect(codigos(gravada().alertas)).not.toContain('BANDEIRAS_DESATUALIZADAS');
  });
});

describe('investimento estimado pelo kit padrão', () => {
  interface Composicao { kit: string; itens: { nome: string; quantidade: number }[]; subtotal: number; margem: number; investimento: number }
  const composicao = () => (gravada() as unknown as { composicaoDoInvestimento: Composicao }).composicaoDoInvestimento;

  it('soma o kit para o sistema dimensionado, com a margem, e grava a composição só para a equipe', async () => {
    const { body: { simulacao } } = await simular(PEDIDO);

    expect(simulacao.investimentoEstimado.valor).toBe(13200);
    expect(simulacao).not.toHaveProperty('composicaoDoInvestimento');
    expect(composicao()).toMatchObject({ kit: 'Kit de teste', subtotal: 11000, margem: 0.2, investimento: 13200 });
    expect(composicao().itens.map(({ nome, quantidade }) => `${quantidade} ${nome}`)).toEqual(['6 Módulo 550 W', '1 Inversor 3 kW', '1 Instalação de teste']);
  });

  it('a troca do inversor custa o inversor escolhido no kit', async () => {
    await simular(PEDIDO);

    const { entrada } = vi.mocked(inserirSimulacao).mock.calls[0][0] as { entrada: { motor: { premissas: { trocaDoInversor: { custo: Decimal } } } } };
    expect(entrada.motor.premissas.trocaDoInversor.custo.toString()).toBe('1980');
  });

  it('o módulo do kit define a potência do dimensionamento', async () => {
    const [modulo, ...resto] = ITENS_DO_KIT_DE_TESTE;
    vi.mocked(listarItensDoKit).mockResolvedValue([{ ...modulo, equipamento: { ...modulo.equipamento, potenciaW: new Decimal(600) } }, ...resto]);

    const { body: { simulacao } } = await simular(PEDIDO);

    expect(gravada().dimensionamento.potenciaModuloW).toBe(600);
    expect(simulacao.dimensionamento.numeroModulos).toBe(6);
  });

  it('sem kit padrão com módulo e inversor ativos → 503, sem gravar', async () => {
    vi.mocked(buscarKitPadrao).mockResolvedValue(undefined);

    const resposta = await simular(PEDIDO);

    expect(resposta.status).toBe(503);
    expect(resposta.body.error.code).toBe('SIMULACAO_INDISPONIVEL');
    expect(inserirSimulacao).not.toHaveBeenCalled();
  });
});
