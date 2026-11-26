import { Decimal } from 'decimal.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EquipamentoDeGeracao, EquipamentoDoCatalogo } from '../repositories/equipamentosRepository.ts';
import { comporKit, type KitCompleto } from '../services/kitsService.ts';

const {
  listarCategorias, listarEquipamentos, cadastrarEquipamento, alterarEquipamento,
  consultarKits, criarKit, alterarKit, detalharKit, incluirItem,
  consultarFormas, alterarForma, existeUsuarioComEmail, listarUsuariosAtivos, criarAdministrador,
} = vi.hoisted(() => ({
  listarCategorias: vi.fn(),
  listarEquipamentos: vi.fn(),
  cadastrarEquipamento: vi.fn(),
  alterarEquipamento: vi.fn(),
  consultarKits: vi.fn(),
  criarKit: vi.fn(),
  alterarKit: vi.fn(),
  detalharKit: vi.fn(),
  incluirItem: vi.fn(),
  consultarFormas: vi.fn(),
  alterarForma: vi.fn(),
  existeUsuarioComEmail: vi.fn(),
  listarUsuariosAtivos: vi.fn(),
  criarAdministrador: vi.fn(),
}));

vi.mock('../repositories/mercadologicoRepository.ts', () => ({ listarCategorias }));
vi.mock('../repositories/equipamentosRepository.ts', () => ({ listarEquipamentos }));
vi.mock('../repositories/usuariosRepository.ts', () => ({ existeUsuarioComEmail, listarUsuariosAtivos }));
vi.mock('../services/equipamentosService.ts', () => ({ cadastrarEquipamento, alterarEquipamento }));
vi.mock('../services/kitsService.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../services/kitsService.ts')>();
  return { ...original, consultarKits, criarKit, alterarKit, detalharKit, incluirItem };
});
vi.mock('../services/configuracoesService.ts', () => ({ consultarFormas, alterarForma }));
vi.mock('../services/authService.ts', () => ({ criarAdministrador }));

import { garantirAdministrador, KITS_DA_AULA, prepararCatalogoDeAula, PRODUTOS_DA_AULA } from '../services/catalogoAulaService.ts';

const CATEGORIAS_INICIAIS = [
  { id: 1, paiId: null, nivel: 1, nome: 'Geração', ativa: true },
  { id: 2, paiId: 1, nivel: 2, nome: 'Módulos fotovoltaicos', ativa: true },
  { id: 3, paiId: null, nivel: 1, nome: 'Conversão', ativa: true },
  { id: 4, paiId: 3, nivel: 2, nome: 'Inversores', ativa: true },
  { id: 5, paiId: null, nivel: 1, nome: 'Estrutura e fixação', ativa: true },
  { id: 6, paiId: 5, nivel: 2, nome: 'Estruturas por telhado', ativa: true },
  { id: 7, paiId: 6, nivel: 3, nome: 'Cerâmica', ativa: true },
  { id: 8, paiId: 6, nivel: 3, nome: 'Metálico', ativa: true },
  { id: 9, paiId: 6, nivel: 3, nome: 'Fibrocimento', ativa: true },
  { id: 10, paiId: null, nivel: 1, nome: 'Elétrica CC', ativa: true },
  { id: 11, paiId: 10, nivel: 2, nome: 'Cabos solares', ativa: true },
  { id: 12, paiId: 10, nivel: 2, nome: 'Conectores', ativa: true },
  { id: 13, paiId: 10, nivel: 2, nome: 'Proteção CC', ativa: true },
  { id: 14, paiId: null, nivel: 1, nome: 'Elétrica CA', ativa: true },
  { id: 15, paiId: 14, nivel: 2, nome: 'Quadros', ativa: true },
  { id: 16, paiId: null, nivel: 1, nome: 'Aterramento', ativa: true },
  { id: 17, paiId: 16, nivel: 2, nome: 'Hastes e conexões', ativa: true },
  { id: 18, paiId: null, nivel: 1, nome: 'Monitoramento', ativa: true },
  { id: 19, paiId: 18, nivel: 2, nome: 'Dataloggers e Wi-Fi', ativa: true },
  { id: 20, paiId: null, nivel: 1, nome: 'Serviços', ativa: true },
  { id: 21, paiId: 20, nivel: 2, nome: 'Projeto e homologação', ativa: true },
  { id: 22, paiId: 20, nivel: 2, nome: 'Mão de obra', ativa: true },
];

function montarKitParaCalculo(indiceDoKit: number): KitCompleto {
  const definicao = KITS_DA_AULA[indiceDoKit];
  const mapa = new Map<string, EquipamentoDoCatalogo>(
    PRODUTOS_DA_AULA.map((produto, indice) => [produto.codigo, {
      id: indice + 1, tipo: produto.tipo, codigo: produto.codigo, nome: produto.nome, categoriaId: 1,
      fabricante: produto.fabricante, modelo: produto.modelo, unidade: produto.unidade, fracionavel: produto.fracionavel,
      multiploDeVenda: produto.multiploDeVenda ? new Decimal(produto.multiploDeVenda) : null,
      potenciaW: produto.potenciaW ? new Decimal(produto.potenciaW) : null,
      degradacaoAnual: produto.degradacaoAnual ? new Decimal(produto.degradacaoAnual) : null,
      registroInmetro: produto.registroInmetro, especificacoes: produto.especificacoes, preco: new Decimal(produto.preco), ativo: true,
    }]),
  );

  const modulo = mapa.get(definicao.itens.find((item) => mapa.get(item.codigo)?.tipo === 'modulo')!.codigo) as EquipamentoDeGeracao;
  const inversores = definicao.itens
    .map((item) => mapa.get(item.codigo)!)
    .filter((equipamento): equipamento is EquipamentoDeGeracao => equipamento.tipo === 'inversor');
  const outros = definicao.itens
    .filter((item) => item.base !== undefined)
    .map((item, indice) => ({
      id: indice + 1, base: item.base!, fator: new Decimal(item.fator!), equipamento: mapa.get(item.codigo)!,
    }));

  return { id: indiceDoKit + 1, nome: definicao.nome, modulo, inversores, outros };
}

describe('catálogo realista para aula (preparar-aula)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('tem códigos únicos, preços positivos, categorias folha válidas e kits completos', () => {
    const codigos = PRODUTOS_DA_AULA.map((produto) => produto.codigo);
    expect(new Set(codigos).size).toBe(codigos.length);

    const nomesFolha = new Set(CATEGORIAS_INICIAIS.filter((categoria) => categoria.nivel >= 2 && categoria.id !== 6).map((c) => c.nome));
    for (const produto of PRODUTOS_DA_AULA) {
      expect(new Decimal(produto.preco).gt(0)).toBe(true);
      expect(nomesFolha.has(produto.categoria)).toBe(true);
      if (produto.tipo === 'modulo' || produto.tipo === 'inversor') {
        expect(produto.fabricante).toBeTruthy();
        expect(produto.modelo).toBeTruthy();
        expect(new Decimal(produto.potenciaW!).gt(0)).toBe(true);
        expect(produto.fracionavel).toBe(false);
      }
    }

    expect(KITS_DA_AULA.filter((kit) => kit.padrao)).toHaveLength(1);
    for (const kit of KITS_DA_AULA) {
      const produtosDoKit = kit.itens.map((item) => PRODUTOS_DA_AULA.find((p) => p.codigo === item.codigo)!);
      expect(produtosDoKit.every(Boolean)).toBe(true);
      expect(produtosDoKit.filter((p) => p.tipo === 'modulo')).toHaveLength(1);
      const potencias = produtosDoKit.filter((p) => p.tipo === 'inversor').map((p) => p.potenciaW);
      expect(potencias.length).toBeGreaterThanOrEqual(8);
      expect(new Set(potencias).size).toBe(potencias.length);
    }
  });

  it('estima investimento final por kWp dentro da faixa real do mercado brasileiro', () => {
    const kitPadrao = montarKitParaCalculo(0);
    const residencial = comporKit(kitPadrao, { numeroModulos: 6, kwpInstalado: new Decimal('3.3'), inversorKw: new Decimal(3) });
    const comercial = comporKit(kitPadrao, { numeroModulos: 20, kwpInstalado: new Decimal('11.0'), inversorKw: new Decimal(10) });

    const rPorKwp = residencial.subtotal.times('1.20').div('3.3').toNumber();
    const cPorKwp = comercial.subtotal.times('1.20').div('11.0').toNumber();

    expect(rPorKwp).toBeGreaterThan(3800);
    expect(rPorKwp).toBeLessThan(5200);
    expect(cPorKwp).toBeGreaterThan(3000);
    expect(cPorKwp).toBeLessThan(4300);
    // Ganho de escala natural (projeto/string box diluídos em sistema maior).
    expect(cPorKwp).toBeLessThan(rPorKwp);
  });

  it('cadastra catálogo, cria kits, troca o padrão, desativa o genérico e ativa formas de pagamento', async () => {
    let proximoEquipamentoId = 100;
    let proximoKitId = 10;
    const kitsNoBanco = [{ id: 1, nome: 'Kit padrão genérico', descricao: null, padrao: true, ativo: true }];

    listarCategorias.mockResolvedValue(CATEGORIAS_INICIAIS);
    listarEquipamentos.mockResolvedValue([]);
    cadastrarEquipamento.mockImplementation(async (dados) => ({ id: proximoEquipamentoId++, ...dados }));
    consultarKits.mockImplementation(async () => [...kitsNoBanco]);
    criarKit.mockImplementation(async ({ nome, descricao }) => {
      const novo = { id: proximoKitId++, nome, descricao: descricao ?? null, padrao: false, ativo: true };
      kitsNoBanco.push(novo);
      return novo;
    });
    detalharKit.mockResolvedValue({ itens: [] });
    incluirItem.mockResolvedValue({});
    alterarKit.mockImplementation(async (id, mudanca) => {
      const alvo = kitsNoBanco.find((k) => k.id === id);
      if (alvo && mudanca.padrao) {
        for (const k of kitsNoBanco) k.padrao = k.id === id;
      }
      if (alvo && mudanca.ativo !== undefined) alvo.ativo = mudanca.ativo;
      return alvo;
    });
    consultarFormas.mockResolvedValue([
      { id: 1, tipo: 'avista', nome: 'À vista', taxaMensal: null, ativa: true },
      { id: 2, tipo: 'parcelado', nome: 'Cartão de crédito', taxaMensal: null, ativa: false },
      { id: 3, tipo: 'financiado', nome: 'Financiamento solar', taxaMensal: null, ativa: false },
    ]);
    alterarForma.mockResolvedValue({});

    const resumo = await prepararCatalogoDeAula(1);

    expect(resumo.produtosCriados).toBe(PRODUTOS_DA_AULA.length);
    expect(resumo.produtosAtualizados).toBe(0);
    expect(resumo.kitsCriados).toBe(KITS_DA_AULA.length);
    expect(resumo.kitPadrao).toBe(KITS_DA_AULA[0].nome);
    expect(resumo.formasAtivadas).toBe(2);
    expect(alterarKit).toHaveBeenCalledWith(1, { ativo: false });
    expect(alterarForma).toHaveBeenCalledTimes(2);
  });

  it('reaproveita administrador existente sem falhar quando o e-mail já está cadastrado', async () => {
    existeUsuarioComEmail.mockResolvedValue(true);
    listarUsuariosAtivos.mockResolvedValue([{ id: 7, nome: 'Admin', email: 'admin@exemplo.com', papel: 'admin' }]);

    const resultado = await garantirAdministrador({ nome: 'Admin', email: 'ADMIN@EXEMPLO.COM', senha: 'senha-segura-123' });

    expect(resultado).toEqual({ id: 7, email: 'admin@exemplo.com', criado: false });
    expect(criarAdministrador).not.toHaveBeenCalled();
  });
});
