import { Decimal } from 'decimal.js';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarApp } from '../app.ts';
import { atualizarEquipamento, buscarEquipamento, existeProdutoNaCategoria, inserirEquipamento, listarEquipamentos } from '../repositories/equipamentosRepository.ts';
import {
  atualizarItemDoKit, buscarKit, buscarKitPadrao, excluirItemDoKit, inserirItemNoKit, listarItensDoKit, tornarKitPadrao, type ItemDoKit,
} from '../repositories/kitsRepository.ts';
import { atualizarCategoria, buscarCategoria, existeSubcategoria, inserirCategoria, listarCategorias, type CategoriaGravada } from '../repositories/mercadologicoRepository.ts';
import { gerarToken } from '../services/authService.ts';
import { arredondarQuantidade, carregarKitDoSimulador, comporKit } from '../services/kitsService.ts';
import { equipamentoDeTeste, ITENS_DO_KIT_DE_TESTE, KIT_PADRAO_DE_TESTE } from './apoio/kitDeTeste.ts';

vi.mock('../repositories/usuariosRepository.ts', () => import('./apoio/usuariosDeTeste.ts'));
vi.mock('../repositories/equipamentosRepository.ts', () => ({
  listarEquipamentos: vi.fn(async () => []), buscarEquipamento: vi.fn(), inserirEquipamento: vi.fn(), atualizarEquipamento: vi.fn(), existeProdutoNaCategoria: vi.fn(),
}));
vi.mock('../repositories/mercadologicoRepository.ts', () => ({
  listarCategorias: vi.fn(), buscarCategoria: vi.fn(), existeSubcategoria: vi.fn(), inserirCategoria: vi.fn(), atualizarCategoria: vi.fn(),
}));
vi.mock('../repositories/kitsRepository.ts', () => ({
  listarKits: vi.fn(async () => []), buscarKit: vi.fn(), buscarKitPadrao: vi.fn(), listarItensDoKit: vi.fn(), inserirKit: vi.fn(), atualizarKit: vi.fn(),
  tornarKitPadrao: vi.fn(), inserirItemNoKit: vi.fn(), atualizarItemDoKit: vi.fn(), excluirItemDoKit: vi.fn(),
}));

const GESTOR = `sessao=${gerarToken({ id: 3, papel: 'gestor' })}`;
const OPERADOR = `sessao=${gerarToken({ id: 2, papel: 'operador' })}`;

// Um pedaço do mercadológico: departamentos (nível 1), categorias (2) e uma subcategoria (3).
const CATEGORIAS: CategoriaGravada[] = [
  { id: 1, paiId: null, nivel: 1, nome: 'Geração', ativa: true },
  { id: 2, paiId: 1, nivel: 2, nome: 'Módulos fotovoltaicos', ativa: true },
  { id: 5, paiId: null, nivel: 1, nome: 'Estrutura e fixação', ativa: true },
  { id: 6, paiId: 5, nivel: 2, nome: 'Estruturas por telhado', ativa: true },
  { id: 7, paiId: 6, nivel: 3, nome: 'Cerâmica', ativa: true },
  { id: 8, paiId: 5, nivel: 2, nome: 'Kits de estrutura', ativa: true },
  { id: 9, paiId: 5, nivel: 2, nome: 'Descontinuada', ativa: false },
];
const MODULO = { tipo: 'modulo', categoriaId: 2, fabricante: 'Fabricante', modelo: 'M600', potenciaW: 600, degradacaoAnual: 0.004, preco: 780.5 };
const MATERIAL = { tipo: 'material', categoriaId: 7, nome: 'Gancho para telha cerâmica', unidade: 'peça', multiploDeVenda: 10, especificacoes: [{ nome: 'Material', valor: 'Inox' }], preco: 12.5 };
const ESTRUTURA = equipamentoDeTeste({ id: 400, tipo: 'material', nome: 'Gancho', categoriaId: 7, preco: new Decimal('12.5') });
const OUTRO_KIT = { id: 2, nome: 'Kit telhado cerâmico', descricao: null, padrao: false, ativo: true };
const ITEM_DE_ESTRUTURA: ItemDoKit = { id: 60, base: 'por_modulo', fator: new Decimal(2), equipamento: ESTRUTURA };

const enviar = (metodo: 'post' | 'patch' | 'delete', rota: string, corpo: object = {}) => request(criarApp())[metodo](rota).set('Cookie', GESTOR).send(corpo);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarCategorias).mockResolvedValue(CATEGORIAS);
  vi.mocked(buscarCategoria).mockImplementation(async (id) => CATEGORIAS.find((categoria) => categoria.id === id));
  vi.mocked(existeSubcategoria).mockImplementation(async (id, somenteAtivas) => CATEGORIAS.some((categoria) => categoria.paiId === id && (!somenteAtivas || categoria.ativa)));
  vi.mocked(existeProdutoNaCategoria).mockResolvedValue(false);
  vi.mocked(inserirEquipamento).mockImplementation(async (dados) => ({ id: 3, ativo: true, ...dados }));
  vi.mocked(buscarKitPadrao).mockResolvedValue(KIT_PADRAO_DE_TESTE);
  vi.mocked(buscarKit).mockImplementation(async (id) => [KIT_PADRAO_DE_TESTE, OUTRO_KIT].find((kit) => kit.id === id));
  vi.mocked(listarItensDoKit).mockImplementation(async (id) => (id === 1 ? ITENS_DO_KIT_DE_TESTE : [ITEM_DE_ESTRUTURA]));
  vi.mocked(buscarEquipamento).mockImplementation(async (id) => [...ITENS_DO_KIT_DE_TESTE.map(({ equipamento }) => equipamento), ESTRUTURA].find((item) => item.id === id));
  vi.mocked(inserirItemNoKit).mockResolvedValue(99);
});

describe('acesso', () => {
  it.each([
    ['post', '/api/admin/equipamentos'], ['patch', '/api/admin/equipamentos/1'], ['post', '/api/admin/mercadologico'], ['patch', '/api/admin/mercadologico/1'],
    ['post', '/api/admin/kits'], ['patch', '/api/admin/kits/1'], ['post', '/api/admin/kits/1/itens'], ['delete', '/api/admin/kits/1/itens/1'],
  ] as const)('%s %s: operador → 403, sem mexer em nada', async (metodo, rota) => {
    const resposta = await request(criarApp())[metodo](rota).set('Cookie', OPERADOR).send({ preco: 650 });

    expect(resposta.status).toBe(403);
    expect(inserirEquipamento).not.toHaveBeenCalled();
    expect(atualizarEquipamento).not.toHaveBeenCalled();
    expect(inserirItemNoKit).not.toHaveBeenCalled();
  });

  it('operador lê o cadastro, o mercadológico e os kits', async () => {
    for (const rota of ['/api/admin/equipamentos', '/api/admin/mercadologico', '/api/admin/kits', '/api/admin/kits/1']) {
      expect((await request(criarApp()).get(rota).set('Cookie', OPERADOR)).status).toBe(200);
    }
  });
});

describe('cadastro de produtos', () => {
  it('cadastra o módulo com o preço como Decimal e o nome de fabricante e modelo', async () => {
    const resposta = await enviar('post', '/api/admin/equipamentos', MODULO);

    expect(resposta.status).toBe(201);
    const dados = vi.mocked(inserirEquipamento).mock.calls[0][0];
    expect(dados.preco.toString()).toBe('780.5');
    expect(dados).toMatchObject({ nome: 'Fabricante M600', unidade: 'un', codigo: null });
    expect(resposta.body.equipamento).toMatchObject({ id: 3, tipo: 'modulo', categoriaId: 2, potenciaW: 600, degradacaoAnual: 0.004, preco: 780.5 });
  });

  it('cadastra material com unidade, múltiplo de venda e especificações, sem potência', async () => {
    const resposta = await enviar('post', '/api/admin/equipamentos', MATERIAL);

    expect(resposta.status).toBe(201);
    const dados = vi.mocked(inserirEquipamento).mock.calls[0][0];
    expect(dados.multiploDeVenda?.toString()).toBe('10');
    expect(dados).toMatchObject({ tipo: 'material', fabricante: null, potenciaW: null, especificacoes: [{ nome: 'Material', valor: 'Inox' }] });
  });

  it.each([
    ['módulo acima de 800 W', { ...MODULO, potenciaW: 900 }, 'potenciaW'],
    ['inversor com degradação', { ...MODULO, tipo: 'inversor', potenciaW: 5000 }, 'degradacaoAnual'],
    ['preço com 3 casas', { ...MODULO, preco: 10.123 }, 'preco'],
    ['preço negativo', { ...MODULO, preco: -1 }, 'preco'],
    ['módulo sem potência', { ...MODULO, potenciaW: undefined }, 'potenciaW'],
    ['módulo em quantidade fracionada', { ...MODULO, fracionavel: true }, 'fracionavel'],
    ['material sem nome', { ...MATERIAL, nome: undefined }, 'nome'],
    ['material com potência', { ...MATERIAL, potenciaW: 100 }, 'potenciaW'],
    ['unidade vazia', { ...MATERIAL, unidade: '' }, 'unidade'],
    ['unidade longa demais', { ...MATERIAL, unidade: 'u'.repeat(21) }, 'unidade'],
    ['sem categoria', { ...MATERIAL, categoriaId: undefined }, 'categoriaId'],
  ])('%s → 400', async (_caso, corpo, campo) => {
    const resposta = await enviar('post', '/api/admin/equipamentos', corpo);

    expect(resposta.status).toBe(400);
    expect(Object.keys(resposta.body.error.fields)).toContain(campo);
    expect(inserirEquipamento).not.toHaveBeenCalled();
  });

  it.each([
    ['um departamento', 1], ['uma categoria com subcategorias', 6], ['uma categoria inativa', 9], ['uma categoria que não existe', 99],
  ])('produto em %s → 400 CATEGORIA_INVALIDA', async (_caso, categoriaId) => {
    const resposta = await enviar('post', '/api/admin/equipamentos', { ...MATERIAL, categoriaId });

    expect(resposta.status).toBe(400);
    expect(resposta.body.error.code).toBe('CATEGORIA_INVALIDA');
    expect(inserirEquipamento).not.toHaveBeenCalled();
  });

  it('código ou fabricante e modelo repetidos → 409', async () => {
    vi.mocked(inserirEquipamento).mockResolvedValue(null);

    expect((await enviar('post', '/api/admin/equipamentos', MODULO)).body.error.code).toBe('EQUIPAMENTO_DUPLICADO');
  });

  it('lista com filtro por tipo e categoria', async () => {
    await request(criarApp()).get('/api/admin/equipamentos?tipo=material&categoriaId=7').set('Cookie', OPERADOR);

    expect(listarEquipamentos).toHaveBeenCalledWith({ tipo: 'material', categoriaId: 7 });
  });

  it('muda o preço e a categoria; sem nada para mudar → 400; inexistente → 404', async () => {
    vi.mocked(atualizarEquipamento).mockImplementation(async (id, mudanca) => (id === 400 ? { ...ESTRUTURA, preco: mudanca.preco ?? ESTRUTURA.preco } : undefined));

    expect((await enviar('patch', '/api/admin/equipamentos/400', { preco: 15, categoriaId: 8 })).body.equipamento.preco).toBe(15);
    expect((await enviar('patch', '/api/admin/equipamentos/400', {})).status).toBe(400);
    expect((await enviar('patch', '/api/admin/equipamentos/9', { preco: 10 })).status).toBe(404);
  });

  it.each([['fracionável', { fracionavel: true }, 'fracionavel'], ['com múltiplo de venda', { multiploDeVenda: 10 }, 'multiploDeVenda']])('módulo não passa a %s → 400, sem gravar', async (_caso, corpo, campo) => {
    const resposta = await enviar('patch', '/api/admin/equipamentos/100', corpo);

    expect(resposta.status).toBe(400);
    expect(Object.keys(resposta.body.error.fields)).toContain(campo);
    expect(atualizarEquipamento).not.toHaveBeenCalled();
  });

  it('material passa a fracionável', async () => {
    vi.mocked(atualizarEquipamento).mockResolvedValue({ ...ESTRUTURA, fracionavel: true });

    const resposta = await enviar('patch', '/api/admin/equipamentos/400', { fracionavel: true, unidade: 'm' });

    expect(resposta.status).toBe(200);
    expect(vi.mocked(atualizarEquipamento).mock.calls[0][1]).toMatchObject({ fracionavel: true, unidade: 'm' });
  });

  it('não desativa o único módulo do kit padrão; desativa um material do kit', async () => {
    vi.mocked(atualizarEquipamento).mockResolvedValue(ESTRUTURA);

    const modulo = await enviar('patch', '/api/admin/equipamentos/100', { ativo: false });
    const inversor = await enviar('patch', '/api/admin/equipamentos/203', { ativo: false });
    const servico = await enviar('patch', '/api/admin/equipamentos/300', { ativo: false });

    expect(modulo.status).toBe(409);
    expect(modulo.body.error.code).toBe('KIT_PADRAO_INCOMPLETO');
    expect(inversor.status).toBe(200);
    expect(servico.status).toBe(200);
  });
});

describe('mercadológico', () => {
  it('devolve a árvore, com as subcategorias dentro de cada categoria', async () => {
    const { body } = await request(criarApp()).get('/api/admin/mercadologico').set('Cookie', OPERADOR);

    expect(body.categorias.map(({ nome }: { nome: string }) => nome)).toEqual(['Geração', 'Estrutura e fixação']);
    const estruturas = body.categorias[1].subcategorias.find(({ id }: { id: number }) => id === 6);
    expect(estruturas.subcategorias).toEqual([{ id: 7, paiId: 6, nivel: 3, nome: 'Cerâmica', ativa: true, subcategorias: [] }]);
  });

  it('cria departamento sem pai e subcategoria no terceiro nível', async () => {
    vi.mocked(inserirCategoria).mockImplementation(async (dados) => ({ id: 50, ativa: true, ...dados }));

    expect((await enviar('post', '/api/admin/mercadologico', { nome: 'Ferramentas' })).body.categoria).toMatchObject({ nivel: 1, paiId: null });
    expect((await enviar('post', '/api/admin/mercadologico', { nome: 'Laje', paiId: 6 })).body.categoria).toMatchObject({ nivel: 3, paiId: 6 });
  });

  it('não passa de três níveis, nem subdivide categoria com produtos; pai inexistente → 404; nome repetido → 409', async () => {
    vi.mocked(existeProdutoNaCategoria).mockImplementation(async (id) => id === 8);
    vi.mocked(inserirCategoria).mockResolvedValue(null);

    expect((await enviar('post', '/api/admin/mercadologico', { nome: 'Quarto nível', paiId: 7 })).body.error.code).toBe('CATEGORIA_INVALIDA');
    expect((await enviar('post', '/api/admin/mercadologico', { nome: 'Nova', paiId: 8 })).body.error.code).toBe('CATEGORIA_EM_USO');
    expect((await enviar('post', '/api/admin/mercadologico', { nome: 'Nova', paiId: 99 })).status).toBe(404);
    expect((await enviar('post', '/api/admin/mercadologico', { nome: 'Cerâmica', paiId: 6 })).body.error.code).toBe('CATEGORIA_DUPLICADA');
  });

  it('não desativa categoria com subcategoria ou produto ativo', async () => {
    vi.mocked(existeProdutoNaCategoria).mockImplementation(async (id) => id === 8);
    vi.mocked(atualizarCategoria).mockImplementation(async (id, mudanca) => ({ ...CATEGORIAS.find((categoria) => categoria.id === id)!, ...mudanca }));

    expect((await enviar('patch', '/api/admin/mercadologico/6', { ativa: false })).body.error.code).toBe('CATEGORIA_EM_USO');
    expect((await enviar('patch', '/api/admin/mercadologico/8', { ativa: false })).body.error.code).toBe('CATEGORIA_EM_USO');
    expect((await enviar('patch', '/api/admin/mercadologico/7', { ativa: false })).status).toBe(200);
  });
});

describe('kits', () => {
  it('mostra os itens e se o kit tem o que o simulador precisa', async () => {
    const padrao = (await request(criarApp()).get('/api/admin/kits/1').set('Cookie', OPERADOR)).body.kit;
    const outro = (await request(criarApp()).get('/api/admin/kits/2').set('Cookie', OPERADOR)).body.kit;

    expect(padrao).toMatchObject({ id: 1, padrao: true, completo: true });
    expect(padrao.itens[0]).toMatchObject({ base: 'dimensionamento', equipamento: { tipo: 'modulo', potenciaW: 550 } });
    expect(outro).toMatchObject({ completo: false, itens: [{ base: 'por_modulo', fator: 2 }] });
    expect(padrao.itens[0].equipamento).not.toHaveProperty('especificacoes');
  });

  it('inclui material com base e fator; sem eles → 400', async () => {
    const semBase = await enviar('post', '/api/admin/kits/2/itens', { equipamentoId: 400 });
    const comBase = await enviar('post', '/api/admin/kits/2/itens', { equipamentoId: 400, base: 'por_kwp', fator: 1.5 });

    expect(semBase.status).toBe(400);
    expect(comBase.status).toBe(201);
    expect(vi.mocked(inserirItemNoKit).mock.calls[0][1]).toMatchObject({ equipamentoId: 400, base: 'por_kwp' });
    expect(vi.mocked(inserirItemNoKit).mock.calls[0][1].fator.toString()).toBe('1.5');
  });

  it('módulo e inversor entram pelo dimensionamento: um módulo só, e inversores de potências diferentes', async () => {
    vi.mocked(listarItensDoKit).mockImplementation(async (id) => (id === 1 ? ITENS_DO_KIT_DE_TESTE : []));

    expect((await enviar('post', '/api/admin/kits/2/itens', { equipamentoId: 100, base: 'por_modulo', fator: 1 })).status).toBe(400);
    expect((await enviar('post', '/api/admin/kits/2/itens', { equipamentoId: 100 })).status).toBe(201);
    expect(vi.mocked(inserirItemNoKit).mock.calls[0][1]).toMatchObject({ base: 'dimensionamento' });
    expect((await enviar('post', '/api/admin/kits/1/itens', { equipamentoId: 100 })).body.error.code).toBe('ITEM_DUPLICADO');
    expect((await enviar('post', '/api/admin/kits/1/itens', { equipamentoId: 203 })).body.error.code).toBe('ITEM_DUPLICADO');
  });

  it('produto inexistente → 404; inativo → 400; já no kit → 409', async () => {
    vi.mocked(buscarEquipamento).mockImplementation(async (id) => (id === 401 ? { ...ESTRUTURA, id, ativo: false } : id === 400 ? ESTRUTURA : undefined));

    expect((await enviar('post', '/api/admin/kits/2/itens', { equipamentoId: 999, base: 'por_projeto', fator: 1 })).status).toBe(404);
    expect((await enviar('post', '/api/admin/kits/2/itens', { equipamentoId: 401, base: 'por_projeto', fator: 1 })).status).toBe(400);
    vi.mocked(inserirItemNoKit).mockResolvedValue(null);
    expect((await enviar('post', '/api/admin/kits/2/itens', { equipamentoId: 400, base: 'por_projeto', fator: 1 })).body.error.code).toBe('ITEM_DUPLICADO');
  });

  it('o kit padrão não perde o módulo nem é desativado; outro kit, sim', async () => {
    const semModulo = await enviar('delete', '/api/admin/kits/1/itens/1');
    const desativar = await enviar('patch', '/api/admin/kits/1', { ativo: false });
    const doOutro = await enviar('delete', '/api/admin/kits/2/itens/60');

    expect(semModulo.body.error.code).toBe('KIT_PADRAO_INCOMPLETO');
    expect(desativar.body.error.code).toBe('KIT_PADRAO_INCOMPLETO');
    expect(doOutro.status).toBe(200);
    expect(excluirItemDoKit).toHaveBeenCalledOnce();
  });

  it('só vira padrão o kit com módulo e inversor ativos', async () => {
    expect((await enviar('patch', '/api/admin/kits/2', { padrao: true })).body.error.code).toBe('KIT_PADRAO_INCOMPLETO');
    expect(tornarKitPadrao).not.toHaveBeenCalled();

    vi.mocked(listarItensDoKit).mockResolvedValue(ITENS_DO_KIT_DE_TESTE);
    expect((await enviar('patch', '/api/admin/kits/2', { padrao: true })).status).toBe(200);
    expect(tornarKitPadrao).toHaveBeenCalledWith(2);
  });

  it('padrão só se liga: desligar → 400', async () => {
    expect((await enviar('patch', '/api/admin/kits/1', { padrao: false })).status).toBe(400);
  });

  it('item de dimensionamento não muda de base; o de material muda', async () => {
    expect((await enviar('patch', '/api/admin/kits/1/itens/1', { fator: 2 })).status).toBe(400);
    expect((await enviar('patch', '/api/admin/kits/2/itens/60', { fator: 3 })).status).toBe(200);
    expect(vi.mocked(atualizarItemDoKit).mock.calls[0][2].fator?.toString()).toBe('3');
  });
});

describe('composição do kit', () => {
  const sistema = { numeroModulos: 7, kwpInstalado: new Decimal('3.85'), inversorKw: new Decimal(3) };
  const item = (base: ItemDoKit['base'], fator: string, dados: Partial<Parameters<typeof equipamentoDeTeste>[0]> = {}): ItemDoKit => ({
    id: 70, base, fator: new Decimal(fator), equipamento: equipamentoDeTeste({ id: 500, tipo: 'material', preco: new Decimal(10), ...dados }),
  });

  async function kitCom(outros: ItemDoKit[]) {
    vi.mocked(listarItensDoKit).mockResolvedValue([...ITENS_DO_KIT_DE_TESTE.slice(0, 3), ...outros]);
    return (await carregarKitDoSimulador())!;
  }

  it('módulos pelo dimensionamento, o inversor escolhido e os demais pela base', async () => {
    const composicao = comporKit(await kitCom([item('por_modulo', '2'), item('por_kwp', '1', { unidade: 'kWp', fracionavel: true }), item('por_projeto', '1'), item('por_inversor', '2')]), sistema);

    expect(composicao.itens.map(({ quantidade }) => quantidade.toString())).toEqual(['7', '1', '14', '3.85', '1', '2']);
    expect(composicao.inversor.potenciaW.toString()).toBe('3000');
    // 7 × 1.000 + 1.980 + (14 + 3,85 + 1 + 2) × 10
    expect(composicao.subtotal.toString()).toBe('9188.5');
  });

  it('arredonda para cima: no múltiplo de venda, na unidade inteira, ou com 2 casas no produto fracionável', () => {
    expect(arredondarQuantidade(new Decimal('14'), { fracionavel: false, multiploDeVenda: new Decimal(10) }).toString()).toBe('20');
    expect(arredondarQuantidade(new Decimal('19.25'), { fracionavel: false, multiploDeVenda: null }).toString()).toBe('20');
    expect(arredondarQuantidade(new Decimal('0.77'), { fracionavel: false, multiploDeVenda: null }).toString()).toBe('1');
    expect(arredondarQuantidade(new Decimal('3.851'), { fracionavel: true, multiploDeVenda: null }).toString()).toBe('3.86');
    expect(arredondarQuantidade(new Decimal('3.85'), { fracionavel: true, multiploDeVenda: null }).toString()).toBe('3.85');
  });

  it('produto inativo fica de fora; sem módulo ou inversor ativo, o simulador fica sem kit', async () => {
    const kit = await kitCom([item('por_projeto', '1', { ativo: false })]);
    expect(kit.outros).toHaveLength(0);

    vi.mocked(listarItensDoKit).mockResolvedValue(ITENS_DO_KIT_DE_TESTE.filter(({ equipamento }) => equipamento.tipo !== 'modulo'));
    expect(await carregarKitDoSimulador()).toBeNull();
    vi.mocked(buscarKitPadrao).mockResolvedValue(undefined);
    expect(await carregarKitDoSimulador()).toBeNull();
  });
});
