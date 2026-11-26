import { Decimal } from 'decimal.js';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarApp } from '../app.ts';
import { buscarClientePorId, excluirCliente, listarClientes, type ClienteResumo } from '../repositories/clientesRepository.ts';
import { listarUltimasImportacoes } from '../repositories/importacoesRepository.ts';
import { contarPropostasVencidas, contarTotais, somarAceitasDesde } from '../repositories/painelRepository.ts';
import { contarPropostasPorStatus, listarPropostas, listarPropostasDoCliente, type PropostaGravada } from '../repositories/propostasRepository.ts';
import { buscarSimulacaoCompleta, contarSimulacoesSemPedido, excluirSimulacoesSemPedido, listarSimulacoes, listarSimulacoesDoCliente } from '../repositories/simulacoesRepository.ts';
import { montarPainel } from '../services/adminService.ts';
import { gerarToken } from '../services/authService.ts';

vi.mock('../repositories/usuariosRepository.ts', () => import('./apoio/usuariosDeTeste.ts'));
vi.mock('../repositories/clientesRepository.ts', () => ({ buscarClientePorId: vi.fn(), listarClientes: vi.fn(), excluirCliente: vi.fn() }));
vi.mock('../repositories/importacoesRepository.ts', () => ({ listarUltimasImportacoes: vi.fn() }));
vi.mock('../repositories/painelRepository.ts', () => ({ contarTotais: vi.fn(), contarPropostasVencidas: vi.fn(), somarAceitasDesde: vi.fn() }));
vi.mock('../repositories/propostasRepository.ts', () => ({ contarPropostasPorStatus: vi.fn(), listarPropostas: vi.fn(), listarPropostasDoCliente: vi.fn() }));
vi.mock('../repositories/simulacoesRepository.ts', () => ({
  listarSimulacoesDoCliente: vi.fn(), listarSimulacoes: vi.fn(), contarSimulacoesSemPedido: vi.fn(), excluirSimulacoesSemPedido: vi.fn(), buscarSimulacaoCompleta: vi.fn(),
}));

const ADMIN = `sessao=${gerarToken({ id: 1, papel: 'admin' })}`;
const OPERADOR = `sessao=${gerarToken({ id: 2, papel: 'operador' })}`;
const CRIADO_EM = new Date('2026-11-03T12:00:00Z');
const MARIA: ClienteResumo = {
  id: 7, nome: 'Maria', email: 'maria@exemplo.com', telefone: '19999990000', cep: '13730250', aceite_em: CRIADO_EM, criado_em: CRIADO_EM,
  logradouro: 'Rua das Flores', numero: '120', complemento: null, bairro: 'Centro', contato_preferido: 'whatsapp', melhor_horario: 'tarde', autoriza_calibracao: true,
};
const RESULTADO_GRAVADO = {
  local: { cidade: 'Mococa', uf: 'SP' },
  pedido: { tipoLigacao: 'monofasico', subgrupo: 'B1', consumoMedioKwh: 400 },
  dimensionamento: { numeroModulos: 6, potenciaModuloW: 550, kwpInstalado: 3.3, inversorKw: 3 },
  investimentoEstimado: { valor: 13200, aviso: '…' },
  indicadores: { economiaMensalMedia: 352.28 },
  premissas: { distribuidora: 'CPFL Santa Cruz' },
};
const RESPOSTAS = { cep: '13730250', perfilDeConsumo: 'noite', telhado: { orientacao: 'norte', horasDeSol: 'de6a8' } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarClientes).mockResolvedValue({ clientes: [MARIA], total: 1 });
  vi.mocked(buscarClientePorId).mockImplementation(async (id) => (id === 7 ? MARIA : undefined));
  vi.mocked(listarSimulacoesDoCliente).mockResolvedValue([{ id: 3, codigo: 'a1f8', criado_em: CRIADO_EM, resultado: RESULTADO_GRAVADO, entrada: { pedido: RESPOSTAS, motor: {} } }]);
  vi.mocked(listarSimulacoes).mockResolvedValue({ simulacoes: [], total: 0 });
  vi.mocked(contarTotais).mockResolvedValue({ clientes: 4, simulacoes: 10, simulacoesComPedido: 4, pedidosNovos: 1 });
  vi.mocked(contarPropostasVencidas).mockResolvedValue(1);
  vi.mocked(somarAceitasDesde).mockResolvedValue(new Decimal('12012.5'));
  vi.mocked(listarUltimasImportacoes).mockResolvedValue([]);
  vi.mocked(contarPropostasPorStatus).mockResolvedValue({ rascunho: 3, enviada: 2, aceita: 1, recusada: 0 });
  vi.mocked(listarPropostas).mockResolvedValue({
    propostas: [{ id: 5, clienteId: 7, clienteNome: 'Maria', status: 'enviada', investimento: new Decimal('12012'), validaAte: '2026-11-13', versao: 1, criadoEm: CRIADO_EM }],
    total: 1,
  });
});

describe('acesso à área restrita', () => {
  it.each(['/api/admin/painel', '/api/admin/clientes', '/api/admin/clientes/7', '/api/admin/simulacoes'])('%s: sem login → 401; operador entra', async (rota) => {
    expect((await request(criarApp()).get(rota)).status).toBe(401);
    expect((await request(criarApp()).get(rota).set('Cookie', OPERADOR)).status).toBe(200);
  });
});

describe('GET /api/admin/painel', () => {
  it('traz as contagens, o funil e a última importação de tarifas', async () => {
    vi.mocked(listarUltimasImportacoes).mockResolvedValue([{
      id: 1, tipo: 'aneel-tarifas', status: 'sem_alteracao', iniciada_em: CRIADO_EM, finalizada_em: CRIADO_EM, versao_da_fonte: 'v', linhas_gravadas: 0, mensagem: null,
    }]);

    const resposta = await request(criarApp()).get('/api/admin/painel').set('Cookie', ADMIN);

    expect(resposta.body.painel).toEqual({
      clientes: 4, simulacoes: 10, simulacoesComPedido: 4, pedidosNovos: 1, propostasPorStatus: { rascunho: 3, enviada: 2, aceita: 1, recusada: 0 },
      propostasVencidas: 1, valorAceitoNoMes: 12012.5,
      ultimaImportacaoDeTarifas: { status: 'sem_alteracao', finalizadaEm: CRIADO_EM.toISOString() },
    });
  });

  it('soma as aceitas desde o dia 1º do mês em São Paulo', async () => {
    await montarPainel(new Date('2026-12-01T02:00:00Z')); // ainda 30/11 em São Paulo

    expect(somarAceitasDesde).toHaveBeenCalledWith('2026-11-01');
    expect(contarPropostasVencidas).toHaveBeenCalledWith('2026-11-30');
  });
});

describe('GET /api/admin/clientes', () => {
  it('pagina de 20 em 20 por padrão e devolve só os campos da lista', async () => {
    const resposta = await request(criarApp()).get('/api/admin/clientes').set('Cookie', ADMIN);

    expect(listarClientes).toHaveBeenCalledWith({ busca: undefined, pagina: 1, porPagina: 20 });
    expect(resposta.body).toEqual({
      clientes: [{ id: 7, nome: 'Maria', email: 'maria@exemplo.com', telefone: '19999990000', criadoEm: CRIADO_EM.toISOString() }],
      pagina: 1, porPagina: 20, total: 1,
    });
  });

  it('busca por nome ou e-mail e limita porPagina=1000 a 100', async () => {
    await request(criarApp()).get('/api/admin/clientes?busca=%20maria%20&pagina=2&porPagina=1000').set('Cookie', ADMIN);

    expect(listarClientes).toHaveBeenCalledWith({ busca: 'maria', pagina: 2, porPagina: 100 });
  });

  it.each(['pagina=0', 'pagina=abc', 'porPagina=-1', 'ordem=nome'])('?%s → 400', async (query) => {
    const resposta = await request(criarApp()).get(`/api/admin/clientes?${query}`).set('Cookie', ADMIN);

    expect(resposta.status).toBe(400);
    expect(listarClientes).not.toHaveBeenCalled();
  });
});

describe('GET /api/admin/clientes/:id', () => {
  it('traz contato, endereço e o resumo das simulações com as respostas do cliente', async () => {
    const resposta = await request(criarApp()).get('/api/admin/clientes/7').set('Cookie', ADMIN);

    expect(resposta.body.cliente).toEqual({
      id: 7, nome: 'Maria', email: 'maria@exemplo.com', telefone: '19999990000', cep: '13730250',
      criadoEm: CRIADO_EM.toISOString(), aceiteEm: CRIADO_EM.toISOString(), contatoPreferido: 'whatsapp', melhorHorario: 'tarde', autorizaUsoParaCalibracao: true,
      endereco: { logradouro: 'Rua das Flores', numero: '120', complemento: null, bairro: 'Centro' },
    });
    expect(resposta.body.simulacoes).toEqual([{
      codigo: 'a1f8', criadaEm: CRIADO_EM.toISOString(), cidade: 'Mococa', distribuidora: 'CPFL Santa Cruz', tipoLigacao: 'monofasico',
      consumoMedioKwh: 400, kwpInstalado: 3.3, investimentoEstimado: 13200, economiaMensalMedia: 352.28, respostas: RESPOSTAS,
    }]);
    expect(listarPropostas).toHaveBeenCalledWith({ clienteId: 7, pagina: 1, porPagina: 100 });
    expect(resposta.body.propostas).toEqual([{ id: 5, status: 'enviada', investimento: 12012, validaAte: '2026-11-13', vencida: expect.any(Boolean), criadoEm: CRIADO_EM.toISOString() }]);
  });

  it('cliente sem endereço informado → endereço nulo', async () => {
    vi.mocked(buscarClientePorId).mockResolvedValue({ ...MARIA, logradouro: null, numero: null, bairro: null });

    const resposta = await request(criarApp()).get('/api/admin/clientes/7').set('Cookie', ADMIN);

    expect(resposta.body.cliente.endereco).toBeNull();
  });

  it('id inexistente → 404', async () => {
    const resposta = await request(criarApp()).get('/api/admin/clientes/99').set('Cookie', ADMIN);

    expect(resposta.status).toBe(404);
    expect(resposta.body.error.code).toBe('CLIENTE_NAO_ENCONTRADO');
  });

  it('id que não é número → 400', async () => {
    expect((await request(criarApp()).get('/api/admin/clientes/abc').set('Cookie', ADMIN)).status).toBe(400);
  });
});

describe('GET /api/admin/simulacoes', () => {
  it('lista com o cliente, quando houve pedido, e sem o resultado inteiro', async () => {
    vi.mocked(listarSimulacoes).mockResolvedValue({
      simulacoes: [
        { codigo: 'a1f8', criado_em: CRIADO_EM, resultado: RESULTADO_GRAVADO, cliente_id: 7, cidade: 'Mococa', uf: 'SP', cliente_nome: 'Maria' },
        { codigo: 'b2c9', criado_em: CRIADO_EM, resultado: RESULTADO_GRAVADO, cliente_id: null, cidade: 'Mococa', uf: 'SP', cliente_nome: null },
      ],
      total: 2,
    });

    const resposta = await request(criarApp()).get('/api/admin/simulacoes').set('Cookie', OPERADOR);

    expect(listarSimulacoes).toHaveBeenCalledWith({ pagina: 1, porPagina: 20 });
    expect(resposta.body).toMatchObject({ pagina: 1, porPagina: 20, total: 2 });
    expect(resposta.body.simulacoes[0]).toEqual({
      codigo: 'a1f8', criadaEm: CRIADO_EM.toISOString(), cidade: 'Mococa', uf: 'SP', distribuidora: 'CPFL Santa Cruz', tipoLigacao: 'monofasico', consumoMedioKwh: 400,
      kwpInstalado: 3.3, investimentoEstimado: 13200, economiaMensalMedia: 352.28, cliente: { id: 7, nome: 'Maria' },
    });
    expect(resposta.body.simulacoes[1].cliente).toBeNull();
  });

  it('aplica os filtros e limita porPagina=1000 a 100', async () => {
    await request(criarApp()).get('/api/admin/simulacoes?de=2026-11-01&ate=2026-11-30&cidade=%20Mococa%20&comPedido=false&porPagina=1000').set('Cookie', OPERADOR);

    expect(listarSimulacoes).toHaveBeenCalledWith({ de: '2026-11-01', ate: '2026-11-30', cidade: 'Mococa', comPedido: false, pagina: 1, porPagina: 100 });
  });

  it.each(['de=ontem', 'ate=2026-13-40', 'comPedido=talvez', 'pagina=0', 'ordem=cidade'])('?%s → 400', async (query) => {
    const resposta = await request(criarApp()).get(`/api/admin/simulacoes?${query}`).set('Cookie', OPERADOR);

    expect(resposta.status).toBe(400);
    expect(listarSimulacoes).not.toHaveBeenCalled();
  });
});

describe('dados do titular (LGPD)', () => {
  const GESTOR = `sessao=${gerarToken({ id: 3, papel: 'gestor' })}`;

  // Um orçamento com duas versões, gravado como o sistema grava: com o custo de cada item e a margem, que são internos.
  // A versão 1 é anterior à lista de itens e guarda só o módulo e o inversor.
  const LISTA_DE_ITENS = [
    { id: 1, equipamentoId: 1, nome: 'Módulo M550', departamento: 'Geração', unidade: 'un', quantidade: 6, precoUnitario: 700, custo: 4200 },
    { id: 2, equipamentoId: 9, nome: 'Mão de obra', departamento: 'Serviços', unidade: 'kWp', quantidade: 3.3, precoUnitario: 500, custo: 1650 },
  ];
  const versao = (id: number, numero: number): PropostaGravada => ({
    id, clienteId: 7, simulacaoId: 5, status: numero === 1 ? 'aceita' : 'rascunho', investimento: new Decimal('15000'), validaAte: '2026-12-01',
    escolhas: { kitId: 1 }, versao: numero, propostaRaizId: numero === 1 ? null : 40, observacoes: 'Prefere instalação em janeiro.', criadoEm: CRIADO_EM,
    snapshot: {
      cliente: { nome: 'Maria', email: 'maria@exemplo.com', telefone: '19999990000', cep: '13730250' },
      ...(numero === 1 ? {
        equipamentos: {
          modulo: { id: 1, fabricante: 'Fabricante', modelo: 'M550', potenciaW: 550, preco: 700, ativo: true, quantidade: 6 },
          inversor: { id: 2, fabricante: 'Fabricante', modelo: 'I3000', potenciaW: 3000, preco: 3500, ativo: true, quantidade: 1 },
        },
      } : { itens: LISTA_DE_ITENS }),
      precos: { subtotal: 12500, margem: 2500, calculado: 15000, ajustes: 0, investimento: 15000 },
      condicoes: [{ id: 9, formaPagamentoId: 1, nome: 'À vista', tipo: 'avista', taxaMensal: 0, parcelas: 1, carenciaDias: 0, entrada: 0, valorParcela: 14250, valorTotal: 14250, economiaMensalMenosParcela: null }],
      entradaDoMotor: { consumoMensal: [] },
    },
  });

  it('gestão exporta os dados do cliente como arquivo JSON, com todas as versões dos orçamentos', async () => {
    vi.mocked(listarPropostasDoCliente).mockResolvedValue([versao(40, 1), versao(41, 2)]);

    const resposta = await request(criarApp()).get('/api/admin/clientes/7/dados').set('Cookie', GESTOR);

    expect(resposta.status).toBe(200);
    expect(resposta.headers['content-disposition']).toMatch(/^attachment; filename="?dados-do-cliente-7\.json"?$/);
    expect(resposta.body.exportadoEm).toEqual(expect.any(String));
    expect(resposta.body.cliente).toMatchObject({ nome: 'Maria', email: 'maria@exemplo.com', aceiteEm: CRIADO_EM.toISOString() });
    expect(resposta.body.simulacoes[0].respostas).toEqual(RESPOSTAS);
    expect(listarPropostasDoCliente).toHaveBeenCalledWith(7);
    expect(resposta.body.propostas.map(({ versao: numero }: { versao: number }) => numero)).toEqual([1, 2]);
    expect(resposta.body.propostas[0]).toMatchObject({
      investimento: 15000, observacoes: 'Prefere instalação em janeiro.', dadosDoCliente: { telefone: '19999990000' },
      itens: [{ nome: 'Fabricante M550', departamento: null, unidade: 'un', quantidade: 6 }, { nome: 'Fabricante I3000', departamento: null, unidade: 'un', quantidade: 1 }],
      condicoes: [{ nome: 'À vista', valorTotal: 14250 }],
    });
    expect(resposta.body.propostas[1].itens).toEqual([
      { nome: 'Módulo M550', departamento: 'Geração', unidade: 'un', quantidade: 6 }, { nome: 'Mão de obra', departamento: 'Serviços', unidade: 'kWp', quantidade: 3.3 },
    ]);
  });

  it('a exportação deixa de fora a composição interna do preço', async () => {
    vi.mocked(listarPropostasDoCliente).mockResolvedValue([versao(40, 1), versao(41, 2)]);

    const resposta = await request(criarApp()).get('/api/admin/clientes/7/dados').set('Cookie', GESTOR);

    expect(resposta.body.propostas[0]).not.toHaveProperty('precos');
    expect(resposta.body.propostas[0]).not.toHaveProperty('entradaDoMotor');
    for (const termo of ['margem', 'precoUnitario', 'custo', '"preco"']) expect(resposta.text).not.toContain(termo);
  });

  it('exportar cliente inexistente → 404', async () => {
    const resposta = await request(criarApp()).get('/api/admin/clientes/99/dados').set('Cookie', GESTOR);

    expect(resposta.status).toBe(404);
    expect(resposta.body.error.code).toBe('CLIENTE_NAO_ENCONTRADO');
  });

  it('operador não exporta nem exclui → 403', async () => {
    expect((await request(criarApp()).get('/api/admin/clientes/7/dados').set('Cookie', OPERADOR)).status).toBe(403);
    expect((await request(criarApp()).delete('/api/admin/clientes/7').set('Cookie', OPERADOR)).status).toBe(403);
    expect(excluirCliente).not.toHaveBeenCalled();
  });

  it('gestão exclui o cliente e tudo o que é dele → 204', async () => {
    vi.mocked(excluirCliente).mockResolvedValue(true);

    const resposta = await request(criarApp()).delete('/api/admin/clientes/7').set('Cookie', GESTOR);

    expect(resposta.status).toBe(204);
    expect(excluirCliente).toHaveBeenCalledWith(7);
  });

  it('excluir cliente inexistente → 404', async () => {
    vi.mocked(excluirCliente).mockResolvedValue(false);

    const resposta = await request(criarApp()).delete('/api/admin/clientes/99').set('Cookie', GESTOR);

    expect(resposta.status).toBe(404);
    expect(resposta.body.error.code).toBe('CLIENTE_NAO_ENCONTRADO');
  });

  it('excluir sem sessão → 401; id inválido → 400', async () => {
    expect((await request(criarApp()).delete('/api/admin/clientes/7')).status).toBe(401);
    expect((await request(criarApp()).delete('/api/admin/clientes/abc').set('Cookie', GESTOR)).status).toBe(400);
    expect(excluirCliente).not.toHaveBeenCalled();
  });
});

describe('limpeza de simulações sem pedido', () => {
  const GESTOR = `sessao=${gerarToken({ id: 3, papel: 'gestor' })}`;
  const NOVENTA_DIAS_MS = 90 * 24 * 60 * 60 * 1000;

  it('prévia: conta as simulações sem pedido criadas antes do prazo, sem excluir', async () => {
    vi.mocked(contarSimulacoesSemPedido).mockResolvedValue(12);
    const antes = Date.now();

    const resposta = await request(criarApp()).get('/api/admin/simulacoes/limpeza?diasSemPedido=90').set('Cookie', GESTOR);

    expect(resposta.status).toBe(200);
    expect(resposta.body).toMatchObject({ diasSemPedido: 90, quantidade: 12 });
    const limite = vi.mocked(contarSimulacoesSemPedido).mock.calls[0][0];
    expect(Math.abs(antes - NOVENTA_DIAS_MS - limite.getTime())).toBeLessThan(5_000);
    expect(excluirSimulacoesSemPedido).not.toHaveBeenCalled();
  });

  it('limpeza: exclui e devolve quantas saíram', async () => {
    vi.mocked(excluirSimulacoesSemPedido).mockResolvedValue(12);

    const resposta = await request(criarApp()).post('/api/admin/simulacoes/limpeza').set('Cookie', GESTOR).send({ diasSemPedido: 90 });

    expect(resposta.status).toBe(200);
    expect(resposta.body).toMatchObject({ diasSemPedido: 90, excluidas: 12 });
    expect(excluirSimulacoesSemPedido).toHaveBeenCalledWith(expect.any(Date));
  });

  it('prazo abaixo de 30 dias, ausente ou com campo a mais → 400', async () => {
    expect((await request(criarApp()).get('/api/admin/simulacoes/limpeza?diasSemPedido=7').set('Cookie', GESTOR)).status).toBe(400);
    expect((await request(criarApp()).post('/api/admin/simulacoes/limpeza').set('Cookie', GESTOR).send({})).status).toBe(400);
    expect((await request(criarApp()).post('/api/admin/simulacoes/limpeza').set('Cookie', GESTOR).send({ diasSemPedido: 10 })).status).toBe(400);
    expect((await request(criarApp()).post('/api/admin/simulacoes/limpeza').set('Cookie', GESTOR).send({ diasSemPedido: 90, comPedido: true })).status).toBe(400);
    expect(excluirSimulacoesSemPedido).not.toHaveBeenCalled();
  });

  it('operador não vê nem executa a limpeza → 403', async () => {
    expect((await request(criarApp()).get('/api/admin/simulacoes/limpeza?diasSemPedido=90').set('Cookie', OPERADOR)).status).toBe(403);
    expect((await request(criarApp()).post('/api/admin/simulacoes/limpeza').set('Cookie', OPERADOR).send({ diasSemPedido: 90 })).status).toBe(403);
    expect(excluirSimulacoesSemPedido).not.toHaveBeenCalled();
  });
});

describe('GET /api/admin/simulacoes/:codigo', () => {
  const CODIGO = 'a1f811c5-cd03-45d1-b9aa-f107b9eefb47';

  it('a equipe vê a simulação completa, com as respostas e o cliente', async () => {
    vi.mocked(buscarSimulacaoCompleta).mockResolvedValue({
      codigo: CODIGO, criado_em: CRIADO_EM, cliente_id: 7, cliente_nome: 'Maria', entrada: { pedido: RESPOSTAS, motor: {} }, resultado: RESULTADO_GRAVADO,
    });

    const resposta = await request(criarApp()).get(`/api/admin/simulacoes/${CODIGO}`).set('Cookie', OPERADOR);

    expect(resposta.status).toBe(200);
    expect(buscarSimulacaoCompleta).toHaveBeenCalledWith(CODIGO);
    expect(resposta.body.simulacao).toMatchObject({
      codigo: CODIGO, criadaEm: CRIADO_EM.toISOString(), cliente: { id: 7, nome: 'Maria' }, respostas: RESPOSTAS, premissas: { distribuidora: 'CPFL Santa Cruz' },
    });
  });

  it('simulação sem pedido vem sem cliente', async () => {
    vi.mocked(buscarSimulacaoCompleta).mockResolvedValue({
      codigo: CODIGO, criado_em: CRIADO_EM, cliente_id: null, cliente_nome: null, entrada: { pedido: RESPOSTAS, motor: {} }, resultado: RESULTADO_GRAVADO,
    });

    expect((await request(criarApp()).get(`/api/admin/simulacoes/${CODIGO}`).set('Cookie', OPERADOR)).body.simulacao.cliente).toBeNull();
  });

  it('inexistente → 404; código inválido → 400; sem sessão → 401', async () => {
    vi.mocked(buscarSimulacaoCompleta).mockResolvedValue(undefined);

    const inexistente = await request(criarApp()).get(`/api/admin/simulacoes/${CODIGO}`).set('Cookie', OPERADOR);

    expect(inexistente.status).toBe(404);
    expect(inexistente.body.error.code).toBe('SIMULACAO_NAO_ENCONTRADA');
    expect((await request(criarApp()).get('/api/admin/simulacoes/abc').set('Cookie', OPERADOR)).status).toBe(400);
    expect((await request(criarApp()).get(`/api/admin/simulacoes/${CODIGO}`)).status).toBe(401);
  });

  it('a prévia da limpeza continua sendo a prévia, e não uma simulação chamada "limpeza"', async () => {
    vi.mocked(contarSimulacoesSemPedido).mockResolvedValue(0);
    const gestor = `sessao=${gerarToken({ id: 3, papel: 'gestor' })}`;

    expect((await request(criarApp()).get('/api/admin/simulacoes/limpeza?diasSemPedido=90').set('Cookie', gestor)).status).toBe(200);
    expect(buscarSimulacaoCompleta).not.toHaveBeenCalled();
  });
});
