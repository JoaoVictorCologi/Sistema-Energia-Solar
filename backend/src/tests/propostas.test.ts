import { Decimal } from 'decimal.js';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarApp } from '../app.ts';
import { buscarClientePorId, type ClienteResumo } from '../repositories/clientesRepository.ts';
import { buscarConfiguracaoComercial, buscarFormaDePagamento } from '../repositories/configuracoesRepository.ts';
import { atualizarEquipamento, buscarEquipamento, inserirEquipamento, type EquipamentoDoCatalogo } from '../repositories/equipamentosRepository.ts';
import { buscarKit, buscarKitPadrao, listarItensDoKit, type ItemDoKit, type KitGravado } from '../repositories/kitsRepository.ts';
import { listarCategorias } from '../repositories/mercadologicoRepository.ts';
import { listarUltimasBandeiras } from '../repositories/bandeirasRepository.ts';
import { buscarUltimoIndicador } from '../repositories/indicadoresRepository.ts';
import { buscarIrradiacaoDoMunicipio } from '../repositories/irradiacaoRepository.ts';
import {
  alterarRascunho, atualizarStatusDaProposta, buscarProposta, criarRascunho, excluirRascunho, listarEventos, listarPropostas, listarVersoes,
  type AjusteGravado, type CondicaoGravada, type EscolhasDaProposta, type EventoDaProposta, type Evento, type NovoItem, type PropostaCalculada, type PropostaGravada,
} from '../repositories/propostasRepository.ts';
import { buscarSimulacaoPorCodigo, buscarSimulacaoPorId } from '../repositories/simulacoesRepository.ts';
import { buscarTarifaVigente } from '../repositories/tarifasRepository.ts';
import { gerarToken } from '../services/authService.ts';
import { hojeEmSaoPaulo, somarDias } from '../utils/datas.ts';
import { AVISTA, CARTAO, CONFIGURACAO_INICIAL, FINANCIAMENTO } from './apoio/comercialDeTeste.ts';
import { mesesVerdes } from './apoio/bandeirasDeTeste.ts';
import { equipamentoDeTeste } from './apoio/kitDeTeste.ts';

vi.mock('../repositories/usuariosRepository.ts', () => import('./apoio/usuariosDeTeste.ts'));
vi.mock('../repositories/clientesRepository.ts', () => ({ buscarClientePorId: vi.fn() }));
vi.mock('../repositories/configuracoesRepository.ts', () => ({ buscarConfiguracaoComercial: vi.fn(), buscarFormaDePagamento: vi.fn() }));
vi.mock('../repositories/equipamentosRepository.ts', () => ({ listarEquipamentos: vi.fn(async () => []), buscarEquipamento: vi.fn(), inserirEquipamento: vi.fn(), atualizarEquipamento: vi.fn() }));
vi.mock('../repositories/kitsRepository.ts', () => ({ buscarKitPadrao: vi.fn(), buscarKit: vi.fn(), listarItensDoKit: vi.fn() }));
vi.mock('../repositories/mercadologicoRepository.ts', () => ({ listarCategorias: vi.fn() }));
vi.mock('../repositories/indicadoresRepository.ts', () => ({ buscarUltimoIndicador: vi.fn() }));
vi.mock('../repositories/bandeirasRepository.ts', () => ({ listarUltimasBandeiras: vi.fn() }));
vi.mock('../repositories/irradiacaoRepository.ts', () => ({ buscarIrradiacaoDoMunicipio: vi.fn() }));
vi.mock('../repositories/municipiosRepository.ts', () => ({ buscarMunicipio: vi.fn(async () => ({ codigoIbge: 3530508, nome: 'Mococa', uf: 'SP' })) }));
vi.mock('../repositories/propostasRepository.ts', () => ({
  criarRascunho: vi.fn(), alterarRascunho: vi.fn(), buscarProposta: vi.fn(), atualizarStatusDaProposta: vi.fn(), excluirRascunho: vi.fn(),
  listarPropostas: vi.fn(), listarVersoes: vi.fn(), listarEventos: vi.fn(),
}));
vi.mock('../repositories/simulacoesRepository.ts', () => ({ buscarSimulacaoPorCodigo: vi.fn(), buscarSimulacaoPorId: vi.fn() }));
vi.mock('../repositories/tarifasRepository.ts', () => ({ buscarTarifaVigente: vi.fn() }));

const ADMIN = `sessao=${gerarToken({ id: 1, papel: 'admin' })}`;
const OPERADOR = `sessao=${gerarToken({ id: 2, papel: 'operador' })}`;
const GESTOR = `sessao=${gerarToken({ id: 3, papel: 'gestor' })}`;
const CODIGO = 'a1f811c5-cd03-45d1-b9aa-f107b9eefb47';
const HSP_MOCOCA = ['5.099', '5.569', '5.31', '5.47', '5', '4.881', '5.072', '5.76', '5.326', '5.407', '5.252', '5.251'];
const TARIFA_B1 = {
  id: 41, subgrupo: 'B1', modalidade: 'Convencional', classe: 'Residencial', subclasse: 'Residencial',
  te: new Decimal('0.25219'), tusd: new Decimal('0.56039'), fioB: new Decimal('0.272853'), inicioVigencia: '2026-04-22', fimVigencia: '2027-04-21',
};
const MARIA: ClienteResumo = {
  id: 7, nome: 'Maria', email: 'maria@exemplo.com', telefone: '19999990000', cep: '13730250', aceite_em: new Date(), criado_em: new Date(),
  logradouro: null, numero: null, complemento: null, bairro: null, contato_preferido: null, melhor_horario: null, autoriza_calibracao: false,
};
const SIMULACAO = {
  id: 3, cliente_id: 7, codigo_ibge: 3530508,
  entrada: { pedido: { cep: '13730250', tipoLigacao: 'monofasico', subgrupo: 'B1', consumoMedioKwh: '400' } },
  resultado: { local: { cidade: 'Mococa', uf: 'SP' } },
};

function equipamento(dados: Partial<EquipamentoDoCatalogo>): EquipamentoDoCatalogo {
  return equipamentoDeTeste({ id: 1, tipo: 'modulo', nome: 'Fabricante M', fabricante: 'Fabricante', modelo: 'M', potenciaW: new Decimal(550), preco: new Decimal(700), categoriaId: 2, ...dados });
}

// Departamentos e categorias que os itens usam.
const CATEGORIAS = [
  { id: 1, paiId: null, nivel: 1, nome: 'Geração', ativa: true }, { id: 2, paiId: 1, nivel: 2, nome: 'Módulos fotovoltaicos', ativa: true },
  { id: 3, paiId: null, nivel: 1, nome: 'Conversão', ativa: true }, { id: 4, paiId: 3, nivel: 2, nome: 'Inversores', ativa: true },
  { id: 5, paiId: null, nivel: 1, nome: 'Serviços', ativa: true }, { id: 6, paiId: 5, nivel: 2, nome: 'Mão de obra', ativa: true },
  { id: 7, paiId: null, nivel: 1, nome: 'Estrutura e fixação', ativa: true }, { id: 8, paiId: 7, nivel: 2, nome: 'Cerâmica', ativa: true },
];
// O kit padrão (1) reproduz o antigo módulo + inversor + instalação de R$ 700 por kWp: 6 × 700 + 3.500 + 3,3 × 700 = 10.010.
const KITS: KitGravado[] = [
  { id: 1, nome: 'Kit padrão', descricao: null, padrao: true, ativo: true },
  { id: 2, nome: 'Kit cerâmico', descricao: null, padrao: false, ativo: true },
];
const REGRAS_DOS_KITS: Record<number, [number, ItemDoKit['base'], string][]> = {
  1: [[1, 'dimensionamento', '1'], [2, 'dimensionamento', '1'], [4, 'por_kwp', '1']],
  2: [[3, 'dimensionamento', '1'], [2, 'dimensionamento', '1'], [4, 'por_kwp', '1'], [5, 'por_modulo', '2']],
};

// O "banco": mesma regra do repository real (só o rascunho muda; erro no cálculo não grava nada).
type ItemNoBanco = NovoItem & { id: number };

interface PropostaNoBanco {
  proposta: PropostaGravada;
  itens: ItemNoBanco[];
  ajustes: AjusteGravado[];
  condicoes: CondicaoGravada[];
  eventos: (EventoDaProposta & { usuarioId: number | null })[];
}

let catalogo: EquipamentoDoCatalogo[];
let banco: PropostaNoBanco[];
let proximoItem: number;

const noBanco = (id: number) => banco.find(({ proposta }) => proposta.id === id);
const comoEvento = ({ usuarioId, tipo, descricao, justificativa }: Evento) => ({ usuarioId, tipo, descricao, justificativa: justificativa ?? null, usuario: null, criadoEm: new Date() });
const comId = <T extends object>(itens: T[]) => itens.map((item) => ({ ...item, id: proximoItem++ }));
const produto = (id: number) => catalogo.find((item) => item.id === id)!;

// O produto vem como está no cadastro agora, ativo ou não: o cálculo é quem recusa o inativo.
function calcularCom(calcular: (estado: never) => PropostaCalculada, escolhas: EscolhasDaProposta, itens: ItemNoBanco[], ajustes: AjusteGravado[], condicoes: CondicaoGravada[]): PropostaCalculada {
  const doRascunho = itens.map(({ equipamentoId, ...item }) => ({ ...item, equipamento: produto(equipamentoId) }));
  return calcular({ escolhas, itens: doRascunho, ajustes, condicoes } as never);
}

// Mesma ordem do repository: lista inteira, inclusão, alteração e remoção. Produto repetido desfaz tudo.
function itensDepoisDa(mudanca: Parameters<typeof alterarRascunho>[1], atuais: ItemNoBanco[]): ItemNoBanco[] | 'item_nao_encontrado' | 'item_duplicado' {
  let itens = mudanca.substituirItens ? comId(mudanca.substituirItens) : [...atuais];
  if (mudanca.novoItem) itens = [...itens, ...comId([mudanca.novoItem])];
  const alterar = mudanca.alterarItem;
  if (alterar) {
    if (!itens.some(({ id }) => id === alterar.id)) return 'item_nao_encontrado';
    itens = itens.map((item) => (item.id === alterar.id
      ? { ...item, equipamentoId: alterar.equipamentoId, origem: 'manual' as const, base: null, fator: null, quantidade: alterar.quantidade } : item));
  }
  if (mudanca.removerItemId) {
    if (!itens.some(({ id }) => id === mudanca.removerItemId)) return 'item_nao_encontrado';
    itens = itens.filter(({ id }) => id !== mudanca.removerItemId);
  }
  return new Set(itens.map(({ equipamentoId }) => equipamentoId)).size === itens.length ? itens : 'item_duplicado';
}

const colunasDoCalculo = ({ investimento, validaAte, snapshot }: PropostaCalculada) => ({ investimento, validaAte, snapshot: JSON.parse(JSON.stringify(snapshot)) as unknown });

function prepararBanco(): void {
  vi.mocked(criarRascunho).mockImplementation(async (dados, calcular) => {
    const origem = dados.copiarDe ? noBanco(dados.copiarDe) : undefined;
    const ajustes = comId(origem?.ajustes ?? []);
    const condicoes = comId(origem?.condicoes ?? []);
    const itens = comId(dados.itens ?? origem?.itens.map(({ id: _id, ...item }) => item) ?? []);
    const id = banco.length + 1;
    const calculada = calcularCom(calcular as never, dados.escolhas, itens, ajustes, condicoes);
    banco.push({
      proposta: {
        id, clienteId: dados.clienteId, simulacaoId: dados.simulacaoId, status: 'rascunho', escolhas: dados.escolhas, versao: dados.versao, propostaRaizId: dados.raizId,
        observacoes: dados.observacoes, criadoEm: new Date(), ...colunasDoCalculo(calculada),
      },
      itens, ajustes, condicoes, eventos: [comoEvento(dados.evento)],
    });
    return id;
  });
  vi.mocked(alterarRascunho).mockImplementation(async (id, mudanca, calcular) => {
    const atual = noBanco(id);
    if (!atual) return 'nao_encontrada';
    if (atual.proposta.status !== 'rascunho') return 'congelada';
    const ajustes = [...atual.ajustes, ...(mudanca.novoAjuste ? comId([{ ...mudanca.novoAjuste, id: 0 }]) : [])];
    const condicoes = [...atual.condicoes, ...(mudanca.novaCondicao ? comId([{ ...mudanca.novaCondicao, id: 0 }]) : [])];
    if (mudanca.removerAjusteId && !ajustes.some((item) => item.id === mudanca.removerAjusteId)) return 'item_nao_encontrado';
    if (mudanca.removerCondicaoId && !condicoes.some((item) => item.id === mudanca.removerCondicaoId)) return 'item_nao_encontrado';
    const novosAjustes = ajustes.filter((item) => item.id !== mudanca.removerAjusteId);
    const novasCondicoes = condicoes.filter((item) => item.id !== mudanca.removerCondicaoId);
    const itens = itensDepoisDa(mudanca, atual.itens);
    if (typeof itens === 'string') return itens;
    const escolhas = mudanca.escolhas ?? atual.proposta.escolhas;
    const calculada = calcularCom(calcular as never, escolhas, itens, novosAjustes, novasCondicoes);
    atual.proposta = {
      ...atual.proposta, ...colunasDoCalculo(calculada), escolhas,
      ...(mudanca.observacoes !== undefined && { observacoes: mudanca.observacoes }), ...(mudanca.enviar && { status: 'enviada' as const }),
    };
    atual.itens = itens;
    atual.ajustes = novosAjustes;
    atual.condicoes = novasCondicoes;
    atual.eventos.push(comoEvento(mudanca.evento));
    return 'alterada';
  });
  vi.mocked(buscarProposta).mockImplementation(async (id) => noBanco(id)?.proposta);
  vi.mocked(listarEventos).mockImplementation(async (id) => noBanco(id)?.eventos ?? []);
  vi.mocked(listarVersoes).mockImplementation(async (raizId) => banco
    .filter(({ proposta }) => proposta.id === raizId || proposta.propostaRaizId === raizId)
    .map(({ proposta: { id, versao, status, investimento, validaAte, criadoEm } }) => ({ id, versao, status, investimento, validaAte, criadoEm })));
  vi.mocked(atualizarStatusDaProposta).mockImplementation(async (id, status, evento) => {
    const atual = noBanco(id)!;
    atual.proposta.status = status;
    atual.eventos.push(comoEvento(evento));
  });
  vi.mocked(excluirRascunho).mockImplementation(async (id) => {
    if (noBanco(id)?.proposta.status !== 'rascunho') return false;
    banco = banco.filter(({ proposta }) => proposta.id !== id);
    return true;
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  catalogo = [
    equipamento({ id: 1 }),
    equipamento({ id: 2, tipo: 'inversor', nome: 'Inversor 3 kW', modelo: 'I3', potenciaW: new Decimal(3000), preco: new Decimal(3500), categoriaId: 4 }),
    equipamento({ id: 3, nome: 'Fabricante M2', modelo: 'M2', preco: new Decimal(800) }),
    equipamentoDeTeste({ id: 4, tipo: 'mao_de_obra', nome: 'Mão de obra', unidade: 'kWp', fracionavel: true, preco: new Decimal(700), categoriaId: 6 }),
    equipamentoDeTeste({ id: 5, tipo: 'material', nome: 'Gancho', preco: new Decimal(10), categoriaId: 8 }),
    equipamento({ id: 6, tipo: 'inversor', nome: 'Inversor 5 kW', modelo: 'I5', potenciaW: new Decimal(5000), preco: new Decimal(5000), categoriaId: 4 }),
  ];
  vi.mocked(listarCategorias).mockResolvedValue(CATEGORIAS);
  vi.mocked(buscarEquipamento).mockImplementation(async (id) => catalogo.find((item) => item.id === id));
  vi.mocked(buscarKitPadrao).mockImplementation(async () => KITS.find(({ padrao }) => padrao));
  vi.mocked(buscarKit).mockImplementation(async (id) => KITS.find((kit) => kit.id === id));
  vi.mocked(listarItensDoKit).mockImplementation(async (kitId) => (REGRAS_DOS_KITS[kitId] ?? []).map(([equipamentoId, base, fator], indice) => ({
    id: kitId * 100 + indice, base, fator: new Decimal(fator), equipamento: produto(equipamentoId),
  })));
  banco = [];
  proximoItem = 1;
  prepararBanco();
  vi.mocked(buscarSimulacaoPorCodigo).mockImplementation(async (codigo) => (codigo === CODIGO ? SIMULACAO : undefined));
  vi.mocked(buscarSimulacaoPorId).mockImplementation(async (id) => (id === SIMULACAO.id ? SIMULACAO : undefined));
  vi.mocked(buscarClientePorId).mockResolvedValue(MARIA);
  vi.mocked(buscarTarifaVigente).mockResolvedValue(TARIFA_B1);
  vi.mocked(buscarIrradiacaoDoMunicipio).mockResolvedValue({ id: 7, hspAnual: new Decimal('5.283'), hspMensal: HSP_MOCOCA.map((hsp) => new Decimal(hsp)) });
  vi.mocked(buscarUltimoIndicador).mockImplementation(async (serie) => ({ data: '2026-09-01', valor: new Decimal(serie === 432 ? '13.75' : '4.58') }));
  vi.mocked(listarUltimasBandeiras).mockImplementation(mesesVerdes);
  vi.mocked(buscarConfiguracaoComercial).mockResolvedValue(CONFIGURACAO_INICIAL);
  vi.mocked(buscarFormaDePagamento).mockImplementation(async (id) => [AVISTA, CARTAO, FINANCIAMENTO].find((forma) => forma.id === id));
});

const novaProposta = (corpo: object = { simulacao: CODIGO }) =>
  request(criarApp()).post('/api/admin/propostas').set('Cookie', OPERADOR).send(corpo);
const comoOperador = (metodo: 'post' | 'patch' | 'delete' | 'get', rota: string, corpo?: object) =>
  request(criarApp())[metodo](`/api/admin/propostas/${rota}`).set('Cookie', OPERADOR).send(corpo);
const enviada = async () => {
  await novaProposta();
  await comoOperador('post', '1/condicoes', { formaPagamentoId: AVISTA.id });
  return (await comoOperador('post', '1/enviar')).body.proposta;
};

describe('acesso', () => {
  it.each([
    ['get', '/api/admin/propostas'], ['post', '/api/admin/propostas'], ['get', '/api/admin/propostas/1'], ['patch', '/api/admin/propostas/1'],
    ['delete', '/api/admin/propostas/1'], ['post', '/api/admin/propostas/1/ajustes'], ['delete', '/api/admin/propostas/1/ajustes/1'], ['post', '/api/admin/propostas/1/condicoes'],
    ['delete', '/api/admin/propostas/1/condicoes/1'], ['post', '/api/admin/propostas/1/enviar'], ['post', '/api/admin/propostas/1/nova-versao'], ['post', '/api/admin/propostas/1/duplicar'],
    ['patch', '/api/admin/propostas/1/status'], ['get', '/api/admin/equipamentos'], ['post', '/api/admin/equipamentos'],
  ] as const)('%s %s sem login → 401', async (metodo, rota) => {
    expect((await request(criarApp())[metodo](rota)).status).toBe(401);
  });

  it.each([['post', '/api/admin/equipamentos'], ['patch', '/api/admin/equipamentos/1']] as const)('%s %s: operador, sem gestão do catálogo → 403', async (metodo, rota) => {
    const resposta = await request(criarApp())[metodo](rota).set('Cookie', OPERADOR).send({ preco: 650 });

    expect(resposta.status).toBe(403);
    expect(atualizarEquipamento).not.toHaveBeenCalled();
    expect(inserirEquipamento).not.toHaveBeenCalled();
  });

  it('operador lê o catálogo e orça', async () => {
    expect((await request(criarApp()).get('/api/admin/equipamentos').set('Cookie', OPERADOR)).status).toBe(200);
    expect((await novaProposta()).status).toBe(201);
  });
});

describe('POST /api/admin/propostas', () => {
  it('nasce do kit padrão e calcula no backend: Σ (preço × quantidade) × (1 + margem)', async () => {
    const resposta = await novaProposta();

    expect(resposta.status).toBe(201);
    const { proposta } = resposta.body;
    // 6 módulos × 700 + inversor 3.500 + 3,3 kWp × 700 de mão de obra = 10.010; com 20% de margem = 12.012.
    expect(proposta.precos).toEqual({ subtotal: 10010, margem: 2002, calculado: 12012, ajustes: 0, investimento: 12012 });
    expect(proposta.investimento).toBe(12012);
    expect(proposta.escolhas.kitId).toBe(1);
    expect(proposta.itens).toEqual([
      expect.objectContaining({ equipamentoId: 1, tipo: 'modulo', departamento: 'Geração', origem: 'kit', base: 'dimensionamento', quantidade: 6, precoUnitario: 700, custo: 4200 }),
      expect.objectContaining({ equipamentoId: 2, tipo: 'inversor', departamento: 'Conversão', origem: 'kit', quantidade: 1, custo: 3500 }),
      expect.objectContaining({ equipamentoId: 4, tipo: 'mao_de_obra', departamento: 'Serviços', origem: 'kit', base: 'por_kwp', quantidade: 3.3, custo: 2310 }),
    ]);
    expect(proposta.cliente).toEqual({ nome: 'Maria', email: 'maria@exemplo.com', telefone: '19999990000', cep: '13730250' });
    expect(proposta.status).toBe('rascunho');
    expect(proposta.versao).toBe(1);
    expect(proposta.validaAte).toBe(somarDias(hojeEmSaoPaulo(new Date()), 10));
    expect(proposta.dimensionamento).toMatchObject({ numeroModulos: 6, kwpInstalado: 3.3, inversorKw: 3 });
    expect(proposta.indicadores.paybackSimplesAnos).toBeGreaterThan(0);
  });

  it('o resultado não traz a estimativa da simulação pública nem a entrada interna do motor', async () => {
    const { body } = await novaProposta();

    expect(body.proposta).not.toHaveProperty('investimentoEstimado');
    expect(body.proposta).not.toHaveProperty('entradaDoMotor');
    expect(banco[0].proposta.snapshot).toHaveProperty('entradaDoMotor');
  });

  it.each([
    ['preço enviado no body', { simulacao: CODIGO, investimento: 1 }, 'investimento'],
    ['simulação que não é código', { simulacao: '3' }, 'simulacao'],
    ['módulo escolhido na criação (os itens vêm do kit)', { simulacao: CODIGO, moduloId: 1 }, 'moduloId'],
  ])('%s → 400, sem gravar', async (_caso, corpo, campo) => {
    const resposta = await novaProposta(corpo);

    expect(resposta.status).toBe(400);
    expect(Object.keys(resposta.body.error.fields)).toContain(campo);
    expect(criarRascunho).not.toHaveBeenCalled();
  });

  it('com outro kit, os itens vêm dele', async () => {
    const { proposta } = (await novaProposta({ simulacao: CODIGO, kitId: 2 })).body;

    expect(proposta.escolhas.kitId).toBe(2);
    expect(proposta.itens.map(({ equipamentoId, quantidade }: { equipamentoId: number; quantidade: number }) => [equipamentoId, quantidade])).toEqual([[3, 6], [2, 1], [4, 3.3], [5, 12]]);
  });

  it('kit inexistente → 404; kit sem módulo ativo → 409, sem gravar', async () => {
    expect((await novaProposta({ simulacao: CODIGO, kitId: 99 })).body.error.code).toBe('KIT_NAO_ENCONTRADO');
    catalogo[0].ativo = false;

    const resposta = await novaProposta();

    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('KIT_INCOMPLETO');
    expect(banco).toHaveLength(0);
  });

  it('simulação inexistente → 404; sem pedido de cliente → 422', async () => {
    expect((await novaProposta({ simulacao: 'b1f811c5-cd03-45d1-b9aa-f107b9eefb47' })).status).toBe(404);

    vi.mocked(buscarSimulacaoPorCodigo).mockResolvedValue({ ...SIMULACAO, cliente_id: null });
    const semCliente = await novaProposta();
    expect(semCliente.status).toBe(422);
    expect(semCliente.body.error.code).toBe('SIMULACAO_SEM_CLIENTE');
  });
});

describe('GET /api/admin/propostas/:id', () => {
  it('mudar a tarifa, o preço e a configuração depois e reabrir a proposta enviada → valores iguais', async () => {
    const emitida = await enviada();
    catalogo[0].preco = new Decimal(9999);
    vi.mocked(buscarTarifaVigente).mockResolvedValue({ ...TARIFA_B1, te: new Decimal('0.9') });
    vi.mocked(buscarConfiguracaoComercial).mockResolvedValue({ ...CONFIGURACAO_INICIAL, margem: new Decimal('0.5') });
    vi.mocked(buscarTarifaVigente).mockClear();

    const reaberta = (await request(criarApp()).get('/api/admin/propostas/1').set('Cookie', ADMIN)).body.proposta;

    expect(reaberta).toEqual(emitida);
    expect(buscarTarifaVigente).not.toHaveBeenCalled();
  });

  it('proposta inexistente → 404', async () => {
    const resposta = await request(criarApp()).get('/api/admin/propostas/99').set('Cookie', ADMIN);

    expect(resposta.status).toBe(404);
    expect(resposta.body.error.code).toBe('PROPOSTA_NAO_ENCONTRADA');
  });

  it('o histórico diz quem fez o quê', async () => {
    await enviada();

    const { historico } = (await request(criarApp()).get('/api/admin/propostas/1').set('Cookie', ADMIN)).body.proposta;

    expect(historico.map((evento: { tipo: string }) => evento.tipo)).toEqual(['criada', 'condicao_adicionada', 'enviada']);
    expect(banco[0].eventos.every((evento) => evento.usuarioId === 2)).toBe(true);
  });
});

describe('PATCH /api/admin/propostas/:id/status', () => {
  const mudarStatus = (status: string, id = 1) => request(criarApp()).patch(`/api/admin/propostas/${id}/status`).set('Cookie', ADMIN).send({ status });

  it('muda para aceita', async () => {
    await enviada();

    const resposta = await mudarStatus('aceita');

    expect(resposta.status).toBe(200);
    expect(resposta.body.proposta.status).toBe('aceita');
  });

  it.each(['cancelada', 'rascunho'])('status inválido (%s) → 400', async (status) => {
    const resposta = await mudarStatus(status);

    expect(resposta.status).toBe(400);
    expect(atualizarStatusDaProposta).not.toHaveBeenCalled();
  });

  it('proposta inexistente → 404', async () => {
    expect((await mudarStatus('recusada', 99)).status).toBe(404);
  });

  it('rascunho precisa ser enviado antes → 409', async () => {
    await novaProposta();

    const resposta = await mudarStatus('aceita');

    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('PROPOSTA_EM_RASCUNHO');
  });

  it('vencida não pode ser aceita → 409, mas pode ser recusada', async () => {
    await enviada();
    banco[0].proposta.validaAte = '2020-01-10';

    const aceita = await mudarStatus('aceita');
    expect(aceita.status).toBe(409);
    expect(aceita.body.error.code).toBe('PROPOSTA_VENCIDA');

    const recusada = await mudarStatus('recusada');
    expect(recusada.status).toBe(200);
    expect(recusada.body.proposta).toMatchObject({ status: 'recusada', vencida: false });
  });

  it('vencida recusada não passa a aceita → 409, e o status não muda', async () => {
    await enviada();
    banco[0].proposta.validaAte = '2020-01-10';
    await mudarStatus('recusada');

    const aceita = await mudarStatus('aceita');

    expect(aceita.status).toBe(409);
    expect(aceita.body.error.code).toBe('PROPOSTA_VENCIDA');
    expect(banco[0].proposta.status).toBe('recusada');
  });

  it('vencida que volta a enviada também não pode ser aceita → 409', async () => {
    await enviada();
    await mudarStatus('recusada');
    banco[0].proposta.validaAte = '2020-01-10';
    await mudarStatus('enviada');

    const aceita = await mudarStatus('aceita');

    expect(aceita.status).toBe(409);
    expect(aceita.body.error.code).toBe('PROPOSTA_VENCIDA');
  });

  it('recusada dentro da validade ainda pode ser aceita', async () => {
    await enviada();
    await mudarStatus('recusada');

    const aceita = await mudarStatus('aceita');

    expect(aceita.status).toBe(200);
    expect(aceita.body.proposta.status).toBe('aceita');
  });

  it('aceita dentro da validade segue valendo depois de vencer', async () => {
    await enviada();
    await mudarStatus('aceita');
    banco[0].proposta.validaAte = '2020-01-10';

    const reconfirmada = await mudarStatus('aceita');

    expect(reconfirmada.status).toBe(200);
    expect(reconfirmada.body.proposta).toMatchObject({ status: 'aceita', vencida: false });
  });
});

describe('GET /api/admin/propostas', () => {
  const LINHA = { id: 1, clienteId: 7, clienteNome: 'Maria', status: 'enviada' as const, investimento: new Decimal('12012'), validaAte: '2020-01-10', versao: 2, criadoEm: new Date() };

  it('filtra por status, pagina e marca as vencidas', async () => {
    vi.mocked(listarPropostas).mockResolvedValue({ propostas: [LINHA], total: 1 });

    const resposta = await request(criarApp()).get('/api/admin/propostas?status=enviada&porPagina=500').set('Cookie', ADMIN);

    expect(listarPropostas).toHaveBeenCalledWith({ status: 'enviada', pagina: 1, porPagina: 100 });
    expect(resposta.body.propostas[0]).toMatchObject({ id: 1, clienteNome: 'Maria', investimento: 12012, vencida: true, versao: 2 });
  });

  it('o filtro "vencida" busca as enviadas com a validade passada', async () => {
    vi.mocked(listarPropostas).mockResolvedValue({ propostas: [], total: 0 });

    await request(criarApp()).get('/api/admin/propostas?status=vencida').set('Cookie', OPERADOR);

    expect(listarPropostas).toHaveBeenCalledWith({ vencidasEm: hojeEmSaoPaulo(new Date()), pagina: 1, porPagina: 20 });
  });

  it('aceita o filtro rascunho e recusa status desconhecido', async () => {
    vi.mocked(listarPropostas).mockResolvedValue({ propostas: [], total: 0 });

    expect((await request(criarApp()).get('/api/admin/propostas?status=rascunho').set('Cookie', OPERADOR)).status).toBe(200);
    expect((await request(criarApp()).get('/api/admin/propostas?status=cancelada').set('Cookie', OPERADOR)).status).toBe(400);
  });
});

describe('ajustes do orçamento', () => {
  const DESCONTO = { tipo: 'desconto', descricao: 'Fechamento na semana', modo: 'valor', valor: 1012 };

  it('total = calculado + ajustes: desconto em reais e acréscimo em percentual sobre o calculado', async () => {
    await novaProposta();

    await comoOperador('post', '1/ajustes', DESCONTO);
    const { proposta } = (await comoOperador('post', '1/ajustes', { tipo: 'acrescimo', descricao: 'Estrutura para laje', modo: 'percentual', valor: 0.05 })).body;

    expect(proposta.precos).toMatchObject({ calculado: 12012, ajustes: -411.4, investimento: 11600.6 });
    expect(proposta.investimento).toBe(11600.6);
    expect(proposta.ajustes.map((ajuste: { valorEmReais: number }) => ajuste.valorEmReais)).toEqual([-1012, 600.6]);
  });

  it('desconto até o limite do painel (10%) não pede justificativa', async () => {
    await novaProposta();

    const resposta = await comoOperador('post', '1/ajustes', { ...DESCONTO, modo: 'percentual', valor: 0.1 });

    expect(resposta.status).toBe(201);
    expect(resposta.body.proposta.investimento).toBe(10810.8);
  });

  it('desconto acima do limite sem justificativa → 400, sem gravar; com justificativa, passa e fica no histórico', async () => {
    await novaProposta();
    const acima = { ...DESCONTO, modo: 'percentual', valor: 0.11 };

    const recusado = await comoOperador('post', '1/ajustes', acima);
    expect(recusado.status).toBe(400);
    expect(recusado.body.error.code).toBe('JUSTIFICATIVA_OBRIGATORIA');
    expect(banco[0].ajustes).toHaveLength(0);

    const aceito = await comoOperador('post', '1/ajustes', { ...acima, justificativa: 'Cliente indicou outros dois vizinhos' });
    expect(aceito.status).toBe(201);
    expect(aceito.body.proposta.historico.at(-1)).toMatchObject({ tipo: 'ajuste_adicionado', justificativa: 'Cliente indicou outros dois vizinhos' });
  });

  it('a soma dos descontos também conta para o limite', async () => {
    await novaProposta();
    const metade = { ...DESCONTO, modo: 'percentual', valor: 0.06 };

    expect((await comoOperador('post', '1/ajustes', metade)).status).toBe(201);
    expect((await comoOperador('post', '1/ajustes', metade)).body.error.code).toBe('JUSTIFICATIVA_OBRIGATORIA');
  });

  it('ajuste que zera o orçamento → 400', async () => {
    await novaProposta();

    const resposta = await comoOperador('post', '1/ajustes', { ...DESCONTO, valor: 12012, justificativa: 'Não faz sentido' });

    expect(resposta.status).toBe(400);
    expect(resposta.body.error.code).toBe('VALOR_FINAL_INVALIDO');
  });

  it.each([
    ['percentual acima de 100%', { ...DESCONTO, modo: 'percentual', valor: 5 }, 'valor'],
    ['valor zero', { ...DESCONTO, valor: 0 }, 'valor'],
    ['tipo desconhecido', { ...DESCONTO, tipo: 'brinde' }, 'tipo'],
    ['sem descrição', { ...DESCONTO, descricao: '' }, 'descricao'],
    ['valor final enviado no body', { ...DESCONTO, investimento: 1 }, 'investimento'],
  ])('%s → 400', async (_caso, corpo, campo) => {
    await novaProposta();

    const resposta = await comoOperador('post', '1/ajustes', corpo);

    expect(resposta.status).toBe(400);
    expect(Object.keys(resposta.body.error.fields)).toContain(campo);
  });

  it('remover o ajuste volta ao calculado; item de outro orçamento → 404', async () => {
    await novaProposta();
    const { ajustes } = (await comoOperador('post', '1/ajustes', DESCONTO)).body.proposta;

    expect((await comoOperador('delete', '1/ajustes/999')).body.error.code).toBe('ITEM_NAO_ENCONTRADO');
    expect((await comoOperador('delete', `1/ajustes/${ajustes[0].id}`)).body.proposta.investimento).toBe(12012);
  });
});

describe('condições de pagamento', () => {
  // R$ 2.012 de desconto deixa o valor final em R$ 10.000, o exemplo da tabela Price.
  const ateDezMil = async () => {
    await novaProposta();
    await comoOperador('post', '1/ajustes', { tipo: 'desconto', descricao: 'Campanha', modo: 'valor', valor: 2012, justificativa: 'Campanha de novembro' });
  };

  it('à vista aplica o desconto da forma', async () => {
    await novaProposta();

    const { condicoes } = (await comoOperador('post', '1/condicoes', { formaPagamentoId: AVISTA.id })).body.proposta;

    expect(condicoes[0]).toMatchObject({ nome: 'À vista', tipo: 'avista', parcelas: 1, entrada: 0, valorParcela: 11411.4, valorTotal: 11411.4, economiaMensalMenosParcela: null });
  });

  it('financiado calcula pela Price, com a entrada escolhida, e compara com a economia do mês', async () => {
    await ateDezMil();

    const { condicoes, indicadores } = (await comoOperador('post', '1/condicoes', { formaPagamentoId: FINANCIAMENTO.id, entrada: 1000, parcelas: 60 })).body.proposta;

    // R$ 9.000 a 1,5% em 60 meses = 228,54.
    expect(condicoes[0]).toMatchObject({ entrada: 1000, parcelas: 60, taxaMensal: 0.015, valorParcela: 228.54, valorTotal: 14712.4 });
    expect(condicoes[0].economiaMensalMenosParcela).toBeCloseTo(indicadores.economiaMensalMedia - 228.54, 1);
  });

  it('sem entrada informada, usa a mínima da forma; sem parcelas, o máximo', async () => {
    await ateDezMil();

    const { condicoes } = (await comoOperador('post', '1/condicoes', { formaPagamentoId: FINANCIAMENTO.id })).body.proposta;

    expect(condicoes[0]).toMatchObject({ entrada: 1000, parcelas: 120 });
  });

  it('parcelado sem juros divide por igual', async () => {
    await ateDezMil();

    const { condicoes } = (await comoOperador('post', '1/condicoes', { formaPagamentoId: CARTAO.id, parcelas: 10 })).body.proposta;

    expect(condicoes[0]).toMatchObject({ valorParcela: 1000, valorTotal: 10000 });
  });

  it('um novo desconto refaz a condição já escolhida', async () => {
    await novaProposta();
    await comoOperador('post', '1/condicoes', { formaPagamentoId: CARTAO.id, parcelas: 12 });

    const { condicoes } = (await comoOperador('post', '1/ajustes', { tipo: 'desconto', descricao: 'Campanha', modo: 'valor', valor: 12 })).body.proposta;

    expect(condicoes[0].valorParcela).toBe(1000);
  });

  it.each([
    ['parcelas acima da forma', { formaPagamentoId: FINANCIAMENTO.id, parcelas: 200 }, 'parcelas'],
    ['parcelas abaixo da forma', { formaPagamentoId: FINANCIAMENTO.id, parcelas: 6 }, 'parcelas'],
    ['carência acima da forma', { formaPagamentoId: FINANCIAMENTO.id, carenciaDias: 180 }, 'carenciaDias'],
    ['entrada abaixo da mínima', { formaPagamentoId: FINANCIAMENTO.id, entrada: 10 }, 'entrada'],
    ['entrada acima do valor final', { formaPagamentoId: FINANCIAMENTO.id, entrada: 20000 }, 'entrada'],
    ['forma inexistente', { formaPagamentoId: 99 }, 'formaPagamentoId'],
    ['valor da parcela enviado no body', { formaPagamentoId: AVISTA.id, valorParcela: 1 }, 'valorParcela'],
  ])('%s → 400, sem gravar', async (_caso, corpo, campo) => {
    await novaProposta();

    const resposta = await comoOperador('post', '1/condicoes', corpo);

    expect(resposta.status).toBe(400);
    expect(Object.keys(resposta.body.error.fields)).toContain(campo);
    expect(banco[0].condicoes).toHaveLength(0);
  });

  it('forma desativada no painel → 400 FORMA_INVALIDA', async () => {
    await novaProposta();
    vi.mocked(buscarFormaDePagamento).mockResolvedValue({ ...CARTAO, ativa: false });

    const resposta = await comoOperador('post', '1/condicoes', { formaPagamentoId: CARTAO.id });

    expect(resposta.body.error.code).toBe('FORMA_INVALIDA');
  });

  it('remover a condição: inexistente → 404', async () => {
    await novaProposta();
    const { condicoes } = (await comoOperador('post', '1/condicoes', { formaPagamentoId: AVISTA.id })).body.proposta;

    expect((await comoOperador('delete', '1/condicoes/999')).status).toBe(404);
    expect((await comoOperador('delete', `1/condicoes/${condicoes[0].id}`)).body.proposta.condicoes).toEqual([]);
  });
});

describe('revisão do rascunho', () => {
  it('revisar premissa sem justificativa → 400', async () => {
    await novaProposta();

    const resposta = await comoOperador('patch', '1', { revisao: { performanceRatio: 0.8 } });

    expect(resposta.status).toBe(400);
    expect(resposta.body.error.code).toBe('JUSTIFICATIVA_OBRIGATORIA');
  });

  it('com justificativa, recalcula com as premissas revisadas; a origem diz "revisado"', async () => {
    await novaProposta();

    const { proposta } = (await comoOperador('patch', '1', { revisao: { performanceRatio: 0.8, telhado: { orientacao: 'leste' } }, justificativa: 'Visita técnica' })).body;

    expect(proposta.premissas).toMatchObject({ performanceRatio: 0.8, telhado: { fator: 0.88 } });
    expect(proposta.premissas.origem).toMatchObject({ performanceRatio: 'revisado', telhado: 'revisado', simultaneidade: 'estimado' });
    expect(proposta.historico.at(-1)).toMatchObject({ tipo: 'revisao', justificativa: 'Visita técnica' });
  });

  it('o telhado revisado refaz a quantidade de módulos que veio do kit, e a mão de obra acompanha', async () => {
    await novaProposta();

    const { proposta } = (await comoOperador('patch', '1', { revisao: { telhado: { orientacao: 'sul' } }, justificativa: 'Telhado voltado ao sul' })).body;

    expect(proposta.itens[0].quantidade).toBeGreaterThan(6);
    expect(proposta.itens[2].quantidade).toBe(proposta.itens[0].quantidade * 0.55);
  });

  it.each([
    ['PR fora da faixa', { revisao: { performanceRatio: 0.95 }, justificativa: 'Teste' }, 'revisao.performanceRatio'],
    ['simultaneidade fora da faixa', { revisao: { simultaneidade: 0.9 }, justificativa: 'Teste' }, 'revisao.simultaneidade'],
    ['quantidade de módulos na revisão (agora é na lista)', { revisao: { quantidadeDeModulos: 8 }, justificativa: 'Teste' }, 'quantidadeDeModulos'],
    ['módulo trocado no rascunho (agora é na lista)', { moduloId: 3, justificativa: 'Teste' }, 'moduloId'],
    ['nada para mudar', {}, 'corpo'],
    ['preço enviado no body', { investimento: 1, observacoes: 'x' }, 'investimento'],
  ])('%s → 400', async (_caso, corpo, campo) => {
    await novaProposta();

    const resposta = await comoOperador('patch', '1', corpo);

    expect(resposta.status).toBe(400);
    expect(Object.keys(resposta.body.error.fields)).toContain(campo);
  });

  it('observações não pedem justificativa nem mudam o valor', async () => {
    await novaProposta();

    const { proposta } = (await comoOperador('patch', '1', { observacoes: 'Ligar depois das 18h' })).body;

    expect(proposta).toMatchObject({ observacoes: 'Ligar depois das 18h', investimento: 12012 });
  });
});

describe('envio e versões', () => {
  it('enviar sem condição de pagamento → 422', async () => {
    await novaProposta();

    const resposta = await comoOperador('post', '1/enviar');

    expect(resposta.status).toBe(422);
    expect(resposta.body.error.code).toBe('PROPOSTA_SEM_CONDICAO');
  });

  it('enviar recalcula com o preço do dia e congela', async () => {
    await novaProposta();
    await comoOperador('post', '1/condicoes', { formaPagamentoId: AVISTA.id });
    catalogo[0].preco = new Decimal(800);

    const { proposta } = (await comoOperador('post', '1/enviar')).body;

    expect(proposta.status).toBe('enviada');
    expect(proposta.itens[0].custo).toBe(4800);
  });

  it.each([
    ['editar', 'patch', '1', { observacoes: 'x' }],
    ['ajustar', 'post', '1/ajustes', { tipo: 'desconto', descricao: 'Campanha', modo: 'valor', valor: 10 }],
    ['incluir condição', 'post', '1/condicoes', { formaPagamentoId: CARTAO.id }],
    ['enviar de novo', 'post', '1/enviar', undefined],
    ['excluir', 'delete', '1', undefined],
  ] as const)('orçamento enviado não muda: %s → 409', async (_caso, metodo, rota, corpo) => {
    await enviada();

    const resposta = await comoOperador(metodo, rota, corpo);

    expect(resposta.status).toBe(409);
    expect(resposta.body.error.code).toBe('PROPOSTA_CONGELADA');
    expect(banco[0].proposta.investimento.toNumber()).toBe(12012);
  });

  it('nova versão copia itens, ajustes e condições, usa os preços novos e não toca na anterior', async () => {
    await novaProposta();
    await comoOperador('post', '1/itens', { equipamentoId: 5, quantidade: 10 });
    await comoOperador('post', '1/condicoes', { formaPagamentoId: AVISTA.id });
    await comoOperador('post', '1/ajustes', { tipo: 'desconto', descricao: 'Campanha', modo: 'valor', valor: 100 });
    const anterior = (await comoOperador('post', '1/enviar')).body.proposta;
    catalogo[0].preco = new Decimal(800);

    const resposta = await comoOperador('post', '1/nova-versao', {});

    expect(resposta.status).toBe(201);
    expect(resposta.body.proposta).toMatchObject({ id: 2, status: 'rascunho', versao: 2, propostaRaizId: 1 });
    expect(resposta.body.proposta.itens[0].custo).toBe(4800);
    expect(resposta.body.proposta.itens.at(-1)).toMatchObject({ equipamentoId: 5, origem: 'manual', quantidade: 10 });
    expect(resposta.body.proposta.ajustes).toHaveLength(1);
    expect(resposta.body.proposta.condicoes).toHaveLength(1);
    expect(resposta.body.proposta.versoes.map((versao: { versao: number; status: string }) => [versao.versao, versao.status])).toEqual([[1, 'enviada'], [2, 'rascunho']]);

    const reaberta = (await comoOperador('get', '1')).body.proposta;
    expect(reaberta.precos).toEqual(anterior.precos);
    expect(reaberta.status).toBe('enviada');
  });

  it('nova versão de um rascunho, ou com outro rascunho aberto → 409', async () => {
    await novaProposta();
    expect((await comoOperador('post', '1/nova-versao', {})).body.error.code).toBe('PROPOSTA_EM_RASCUNHO');

    await comoOperador('post', '1/condicoes', { formaPagamentoId: AVISTA.id });
    await comoOperador('post', '1/enviar');
    await comoOperador('post', '1/nova-versao', {});

    expect((await comoOperador('post', '1/nova-versao', {})).body.error.code).toBe('RASCUNHO_JA_EXISTE');
  });

  it('a versão de uma versão continua na mesma família', async () => {
    await enviada();
    await comoOperador('post', '1/nova-versao', {});
    await comoOperador('post', '2/enviar');

    const { proposta } = (await comoOperador('post', '2/nova-versao', {})).body;

    expect(proposta).toMatchObject({ versao: 3, propostaRaizId: 1 });
  });

  it('duplicar cria outro orçamento, na versão 1, e pode partir de outro kit', async () => {
    await enviada();

    const { proposta } = (await comoOperador('post', '1/duplicar', { kitId: 2 })).body;

    expect(proposta).toMatchObject({ id: 2, status: 'rascunho', versao: 1, propostaRaizId: null, escolhas: { kitId: 2 } });
    expect(proposta.itens[0].equipamentoId).toBe(3);
    expect(proposta.condicoes).toHaveLength(1);
  });

  it('nova versão de um orçamento anterior aos itens nasce do kit padrão', async () => {
    await enviada();
    banco[0].proposta.snapshot = { ...(banco[0].proposta.snapshot as object), itens: undefined };
    banco[0].itens = [];

    const { proposta } = (await comoOperador('post', '1/nova-versao', {})).body;

    expect(proposta.itens.map(({ equipamentoId }: { equipamentoId: number }) => equipamentoId)).toEqual([1, 2, 4]);
  });

  it('excluir rascunho → 204; inexistente → 404', async () => {
    await novaProposta();

    expect((await comoOperador('delete', '1')).status).toBe(204);
    expect(banco).toHaveLength(0);
    expect((await comoOperador('delete', '99')).status).toBe(404);
  });

  it('a margem nova do painel vale só para os orçamentos seguintes', async () => {
    await enviada();
    vi.mocked(buscarConfiguracaoComercial).mockResolvedValue({ ...CONFIGURACAO_INICIAL, margem: new Decimal('0.25') });

    const nova = (await novaProposta()).body.proposta;

    expect(nova.investimento).toBe(12512.5);
    expect(nova.configuracaoUsada.margem).toBe(0.25);
    expect((await comoOperador('get', '1')).body.proposta.investimento).toBe(12012);
  });
});


describe('itens do orçamento', () => {
  const itemDo = async (equipamentoId: number) => (await comoOperador('get', '1')).body.proposta.itens.find((item: { equipamentoId: number }) => item.equipamentoId === equipamentoId);

  it('inclui um produto ativo com a quantidade, como item manual', async () => {
    await novaProposta();

    const resposta = await comoOperador('post', '1/itens', { equipamentoId: 5, quantidade: 10 });

    expect(resposta.status).toBe(201);
    expect(resposta.body.proposta.itens.at(-1)).toMatchObject({ equipamentoId: 5, departamento: 'Estrutura e fixação', origem: 'manual', quantidade: 10, custo: 100 });
    expect(resposta.body.proposta.precos.subtotal).toBe(10110);
    expect(resposta.body.proposta.historico.at(-1)).toMatchObject({ tipo: 'item_incluido' });
  });

  it('quantidade com fração só em produto fracionável; produto repetido → 409; inexistente → 404; inativo → 400', async () => {
    await novaProposta();
    catalogo[2].ativo = false;

    expect(Object.keys((await comoOperador('post', '1/itens', { equipamentoId: 5, quantidade: 1.5 })).body.error.fields)).toContain('quantidade');
    expect((await comoOperador('post', '1/itens', { equipamentoId: 1, quantidade: 2 })).body.error.code).toBe('ITEM_DUPLICADO');
    expect((await comoOperador('post', '1/itens', { equipamentoId: 99, quantidade: 1 })).status).toBe(404);
    expect((await comoOperador('post', '1/itens', { equipamentoId: 3, quantidade: 1 })).body.error.code).toBe('EQUIPAMENTO_INVALIDO');
    expect(banco[0].itens).toHaveLength(3);
  });

  it('editar a quantidade torna o item manual; os itens do kit recalculam e os manuais ficam', async () => {
    await novaProposta();
    await comoOperador('post', '1/itens', { equipamentoId: 5, quantidade: 10 });
    const modulo = await itemDo(1);

    const { proposta } = (await comoOperador('patch', `1/itens/${modulo.id}`, { quantidade: 8 })).body;

    expect(proposta.itens[0]).toMatchObject({ origem: 'manual', quantidade: 8, custo: 5600 });
    // A mão de obra é do kit: 8 × 0,55 = 4,4 kWp. O gancho é manual e continua 10.
    expect(proposta.itens.find((item: { equipamentoId: number }) => item.equipamentoId === 4)).toMatchObject({ origem: 'kit', quantidade: 4.4 });
    expect(proposta.itens.find((item: { equipamentoId: number }) => item.equipamentoId === 5)).toMatchObject({ quantidade: 10 });
  });

  it('o histórico mostra a quantidade com vírgula e o nome do kit sem repetir a palavra', async () => {
    await novaProposta();
    const maoDeObra = await itemDo(4);

    const { proposta } = (await comoOperador('patch', `1/itens/${maoDeObra.id}`, { quantidade: 4.5 })).body;
    const deVolta = (await comoOperador('post', '1/voltar-ao-kit')).body.proposta;

    expect(proposta.historico.map(({ descricao }: { descricao: string }) => descricao)).toEqual([
      'Orçamento criado a partir da simulação. Kit: Kit padrão.', 'Item alterado: 4,5 × Mão de obra.',
    ]);
    expect(deVolta.historico.at(-1).descricao).toBe('Lista refeita pelo kit de origem: Kit padrão.');
  });

  it('trocar o produto de um item mantém a quantidade e o torna manual', async () => {
    await novaProposta();
    const modulo = await itemDo(1);

    const { proposta } = (await comoOperador('patch', `1/itens/${modulo.id}`, { equipamentoId: 3 })).body;

    expect(proposta.itens[0]).toMatchObject({ equipamentoId: 3, origem: 'manual', quantidade: 6, custo: 4800 });
    expect(proposta.historico.at(-1)).toMatchObject({ tipo: 'item_alterado' });
  });

  it('remove um item; o último módulo ou inversor não sai', async () => {
    await novaProposta();
    const maoDeObra = await itemDo(4);
    const inversor = await itemDo(2);

    expect((await comoOperador('delete', `1/itens/${maoDeObra.id}`)).body.proposta.precos.subtotal).toBe(7700);
    const semInversor = await comoOperador('delete', `1/itens/${inversor.id}`);

    expect(semInversor.status).toBe(409);
    expect(semInversor.body.error.code).toBe('ITEM_OBRIGATORIO');
    expect(banco[0].itens).toHaveLength(2);
    expect((await comoOperador('delete', '1/itens/999')).status).toBe(404);
  });

  it('um segundo modelo de módulo e um segundo inversor entram, com aviso', async () => {
    await novaProposta();
    await comoOperador('post', '1/itens', { equipamentoId: 3, quantidade: 2 });

    const { proposta } = (await comoOperador('post', '1/itens', { equipamentoId: 6, quantidade: 1 })).body;

    const codigos = proposta.alertas.map(({ codigo }: { codigo: string }) => codigo);
    expect(codigos).toContain('MODULOS_DIFERENTES');
    // 8 módulos (4,4 kWp) e 8 kW de inversores: o sistema da lista inteira vai ao cálculo.
    expect(proposta.dimensionamento).toMatchObject({ numeroModulos: 8, kwpInstalado: 4.4, inversorKw: 8, potenciaModuloW: null });
  });

  it('geração muito acima ou abaixo do consumo gera aviso, sem bloquear', async () => {
    await novaProposta();
    const modulo = await itemDo(1);

    const muitos = (await comoOperador('patch', `1/itens/${modulo.id}`, { quantidade: 12 })).body.proposta;
    const poucos = (await comoOperador('patch', `1/itens/${modulo.id}`, { quantidade: 3 })).body.proposta;

    expect(muitos.alertas.map(({ codigo }: { codigo: string }) => codigo)).toEqual(expect.arrayContaining(['GERACAO_ACIMA_DO_CONSUMO', 'RAZAO_CC_CA_FORA_DA_FAIXA']));
    expect(poucos.alertas.map(({ codigo }: { codigo: string }) => codigo)).toContain('GERACAO_ABAIXO_DO_CONSUMO');
  });

  it('trifásico de consumo baixo: o kit segue o alvo compensável da simulação, e a revisão da simultaneidade muda os módulos', async () => {
    const pedido = { cep: '13730250', tipoLigacao: 'trifasico', subgrupo: 'B1', consumoMedioKwh: '400' };
    vi.mocked(buscarSimulacaoPorCodigo).mockResolvedValue({ ...SIMULACAO, entrada: { pedido } });
    vi.mocked(buscarSimulacaoPorId).mockResolvedValue({ ...SIMULACAO, entrada: { pedido } });

    const { proposta } = (await novaProposta()).body;
    const revisada = (await comoOperador('patch', '1', { revisao: { simultaneidade: 0.7 }, justificativa: 'Consumo de dia' })).body.proposta;

    const modulos = (dados: { itens: { tipo: string; quantidade: number }[] }) => dados.itens.find(({ tipo }) => tipo === 'modulo')!.quantidade;
    // O mesmo dimensionamento da simulação: o número de módulos do kit é o do motor.
    expect(modulos(proposta)).toBe(proposta.dimensionamento.numeroModulos);
    // A geração é comparada com o que a conta compensa, não com o consumo inteiro: sem aviso falso de geração baixa.
    expect(proposta.alertas.map(({ codigo }: { codigo: string }) => codigo)).not.toContain('GERACAO_ABAIXO_DO_CONSUMO');
    // Mais simultaneidade, mais energia consumida na hora, que economiza a tarifa cheia: a fatura chega ao mínimo com
    // menos geração. De 0,30 para 0,70, o kit passa de 6 para 5 módulos, igual ao dimensionamento.
    expect([modulos(proposta), modulos(revisada)]).toEqual([6, 5]);
    expect(modulos(revisada)).toBe(revisada.dimensionamento.numeroModulos);
  });

  it('trocar o kit refaz a lista; voltar ao kit descarta as edições', async () => {
    await novaProposta();
    await comoOperador('post', '1/itens', { equipamentoId: 5, quantidade: 10 });

    const outroKit = (await comoOperador('patch', '1', { kitId: 2 })).body.proposta;
    const modulo = outroKit.itens[0];
    await comoOperador('patch', `1/itens/${modulo.id}`, { quantidade: 20 });
    const deVolta = (await comoOperador('post', '1/voltar-ao-kit')).body.proposta;

    expect(outroKit.escolhas.kitId).toBe(2);
    expect(outroKit.itens.map(({ equipamentoId }: { equipamentoId: number }) => equipamentoId)).toEqual([3, 2, 4, 5]);
    expect(deVolta.itens[0]).toMatchObject({ equipamentoId: 3, origem: 'kit', quantidade: 6 });
    expect(deVolta.historico.at(-1)).toMatchObject({ tipo: 'voltou_ao_kit' });
  });

  it('produto desativado depois: o próximo cálculo pede para trocar ou retirar', async () => {
    await novaProposta();
    catalogo[3].ativo = false;

    const resposta = await comoOperador('patch', '1', { observacoes: 'x' });

    expect(resposta.status).toBe(400);
    expect(resposta.body.error.message).toContain('Mão de obra está inativo');
  });

  it('orçamento enviado não muda os itens → 409', async () => {
    await enviada();

    expect((await comoOperador('post', '1/itens', { equipamentoId: 5, quantidade: 1 })).body.error.code).toBe('PROPOSTA_CONGELADA');
    expect((await comoOperador('post', '1/voltar-ao-kit')).body.error.code).toBe('PROPOSTA_CONGELADA');
  });

  it('orçamento enviado responde 409 antes de validar produto, forma de pagamento ou kit', async () => {
    await enviada();
    catalogo[4].ativo = false;
    vi.mocked(buscarFormaDePagamento).mockResolvedValue({ ...FINANCIAMENTO, ativa: false });

    expect((await comoOperador('post', '1/itens', { equipamentoId: 5, quantidade: 1 })).body.error.code).toBe('PROPOSTA_CONGELADA');
    expect((await comoOperador('post', '1/condicoes', { formaPagamentoId: FINANCIAMENTO.id })).body.error.code).toBe('PROPOSTA_CONGELADA');
    expect((await comoOperador('patch', '1', { kitId: 99 })).body.error.code).toBe('PROPOSTA_CONGELADA');
  });

  it('alterar ou remover item de orçamento enviado → 409, mesmo com item inexistente', async () => {
    await enviada();
    const itemId = (await comoOperador('get', '1')).body.proposta.itens[0].id;

    for (const id of [itemId, 999]) {
      expect((await comoOperador('patch', `1/itens/${id}`, { quantidade: 2 })).body.error.code).toBe('PROPOSTA_CONGELADA');
      expect((await comoOperador('delete', `1/itens/${id}`)).body.error.code).toBe('PROPOSTA_CONGELADA');
    }
  });
});

describe('mão de obra no documento do cliente', () => {
  const documentoCom = async (modo: 'item' | 'nos_itens' | 'no_total') => {
    vi.mocked(buscarConfiguracaoComercial).mockResolvedValue({ ...CONFIGURACAO_INICIAL, maoDeObraNoOrcamento: modo });
    return (await novaProposta()).body.proposta.documento;
  };
  const valores = (documento: { itens: { nome: string; valor: number | null }[] }) => documento.itens.map(({ nome, valor }) => [nome, valor]);

  it('como item: a mão de obra aparece, e cada item leva a margem', async () => {
    const documento = await documentoCom('item');

    expect(documento).toMatchObject({ maoDeObra: 'item', mostraValores: true });
    expect(valores(documento)).toEqual([['Fabricante M', 5040], ['Inversor 3 kW', 4200], ['Mão de obra', 2772]]);
  });

  it('nos itens: a mão de obra some e o valor dela fica rateado entre os outros', async () => {
    const documento = await documentoCom('nos_itens');

    // 12.012 rateado pelo custo de módulos (4.200) e inversor (3.500).
    expect(valores(documento)).toEqual([['Fabricante M', 6552], ['Inversor 3 kW', 5460]]);
  });

  it('o rateio fecha no centavo: a sobra do arredondamento fica no item de maior valor', async () => {
    vi.mocked(buscarConfiguracaoComercial).mockResolvedValue({ ...CONFIGURACAO_INICIAL, maoDeObraNoOrcamento: 'nos_itens' });
    await novaProposta();

    const { proposta } = (await comoOperador('post', '1/itens', { equipamentoId: 5, quantidade: 1 })).body;

    // 12.024 rateado por 4.200, 3.500 e 10 dá 6.550,04 + 5.458,37 + 15,60 = 12.024,01 antes do acerto.
    expect(valores(proposta.documento)).toEqual([['Fabricante M', 6550.03], ['Inversor 3 kW', 5458.37], ['Gancho', 15.6]]);
    expect(proposta.precos.calculado).toBe(12024);
  });

  it('no total: a mão de obra some e o documento mostra só as quantidades', async () => {
    const documento = await documentoCom('no_total');

    expect(documento.mostraValores).toBe(false);
    expect(valores(documento)).toEqual([['Fabricante M', null], ['Inversor 3 kW', null]]);
  });

  it('o valor final é o mesmo nos três modos, e o documento nunca traz custo', async () => {
    const investimentos = [];
    for (const modo of ['item', 'nos_itens', 'no_total'] as const) {
      vi.mocked(buscarConfiguracaoComercial).mockResolvedValue({ ...CONFIGURACAO_INICIAL, maoDeObraNoOrcamento: modo });
      const { proposta } = (await novaProposta()).body;
      investimentos.push(proposta.investimento);
      expect(JSON.stringify(proposta.documento)).not.toMatch(/custo|precoUnitario/);
    }

    expect(investimentos).toEqual([12012, 12012, 12012]);
  });
});
