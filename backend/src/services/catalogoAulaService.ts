// Catálogo realista de equipamentos, materiais, serviços e kits para demonstração em aula (sem clientes nem simulações).
// Preços de custo baseados em referências de distribuidores solares no Brasil (2025/2026); com margem de 20%, resulta em
// ~R$ 4.500/kWp (sistema residencial de 3,3 kWp) a ~R$ 3.600/kWp (sistema comercial de 11 kWp).
import { Decimal } from 'decimal.js';
import { listarEquipamentos, type DadosDoEquipamento, type EquipamentoDoCatalogo } from '../repositories/equipamentosRepository.ts';
import { listarCategorias } from '../repositories/mercadologicoRepository.ts';
import { existeUsuarioComEmail, listarUsuariosAtivos } from '../repositories/usuariosRepository.ts';
import type { EspecificacaoDoProduto, TipoDeEquipamento } from '../tipos/tabelas.ts';
import { criarAdministrador } from './authService.ts';
import { alterarForma, consultarFormas } from './configuracoesService.ts';
import { alterarEquipamento, cadastrarEquipamento } from './equipamentosService.ts';
import { alterarKit, criarKit, detalharKit, incluirItem, consultarKits, type BaseDeQuantidade } from './kitsService.ts';

export interface ProdutoDaAula {
  codigo: string;
  nome: string;
  tipo: TipoDeEquipamento;
  categoria: string;
  fabricante: string | null;
  modelo: string | null;
  unidade: string;
  fracionavel: boolean;
  multiploDeVenda: string | null;
  potenciaW: string | null;
  degradacaoAnual: string | null;
  registroInmetro: string | null;
  especificacoes: EspecificacaoDoProduto[];
  preco: string;
}

export interface ItemDoKitDaAula {
  codigo: string;
  base?: BaseDeQuantidade;
  fator?: string;
}

export interface KitDaAula {
  nome: string;
  descricao: string;
  padrao: boolean;
  itens: ItemDoKitDaAula[];
}

const INVERSORES_GROWATT: [number, string, string, string][] = [
  [2, 'MIN 2000TL-X', '1750.00', 'Monofásico 220V · 1 MPPT'],
  [3, 'MIN 3000TL-X', '2150.00', 'Monofásico 220V · 2 MPPTs'],
  [4, 'MIN 4200TL-X', '2550.00', 'Monofásico 220V · 2 MPPTs'],
  [5, 'MIN 5000TL-X', '2950.00', 'Monofásico 220V · 2 MPPTs'],
  [6, 'MIN 6000TL-X', '3350.00', 'Monofásico 220V · 2 MPPTs'],
  [8, 'MOD 8000TL3-X', '4250.00', 'Trifásico 380V · 2 MPPTs'],
  [10, 'MOD 10KTL3-X', '4950.00', 'Trifásico 380V · 2 MPPTs'],
  [12, 'MOD 12KTL3-X', '5900.00', 'Trifásico 380V · 2 MPPTs'],
  [15, 'MOD 15KTL3-X', '7400.00', 'Trifásico 380V · 2 MPPTs'],
  [20, 'MID 20KTL3-X', '9200.00', 'Trifásico 380V · 2 MPPTs'],
  [25, 'MID 25KTL3-X', '11200.00', 'Trifásico 380V · 3 MPPTs'],
  [30, 'MID 30KTL3-X', '13400.00', 'Trifásico 380V · 3 MPPTs'],
  [50, 'MAC 50KTL3-X LV', '20500.00', 'Trifásico 220/380V · 3 MPPTs'],
  [75, 'MAX 75KTL3-LV', '31000.00', 'Trifásico 380V · 6 MPPTs'],
];

const INVERSORES_SUNGROW: [number, string, string, string][] = [
  [3, 'SG3.0RS', '2650.00', 'Monofásico 220V · 2 MPPTs · AFCI'],
  [5, 'SG5.0RS', '3550.00', 'Monofásico 220V · 2 MPPTs · AFCI'],
  [8, 'SG8.0RS', '4850.00', 'Monofásico 220V · 3 MPPTs · AFCI'],
  [10, 'SG10RT', '5950.00', 'Trifásico 380V · 2 MPPTs · AFCI'],
  [15, 'SG15RT', '8400.00', 'Trifásico 380V · 2 MPPTs · AFCI'],
  [25, 'SG25CX-P2', '12600.00', 'Trifásico 380V · 3 MPPTs · AFCI'],
  [50, 'SG50CX-P2', '23200.00', 'Trifásico 380V · 4 MPPTs · AFCI'],
  [75, 'SG75CX-P2', '34500.00', 'Trifásico 380V · 6 MPPTs · AFCI'],
];

function montarInversor(prefixo: string, fabricante: string, [kw, modelo, preco, detalhe]: [number, string, string, string]): ProdutoDaAula {
  return {
    codigo: `${prefixo}-${kw}K`, nome: `Inversor ${fabricante} ${modelo} (${kw} kW)`, tipo: 'inversor', categoria: 'Inversores',
    fabricante, modelo, unidade: 'un', fracionavel: false, multiploDeVenda: null, potenciaW: String(kw * 1000), degradacaoAnual: null,
    registroInmetro: null, especificacoes: [{ nome: 'Topologia', valor: detalhe }, { nome: 'Garantia', valor: '10 anos' }], preco,
  };
}

export const PRODUTOS_DA_AULA: ProdutoDaAula[] = [
  {
    codigo: 'CAN-550', nome: 'Módulo Canadian Solar HiKu6 550W Monocristalino', tipo: 'modulo', categoria: 'Módulos fotovoltaicos',
    fabricante: 'Canadian Solar', modelo: 'CS6W-550MS', unidade: 'un', fracionavel: false, multiploDeVenda: null, potenciaW: '550',
    degradacaoAnual: '0.0055', registroInmetro: '005232/2021',
    especificacoes: [{ nome: 'Tecnologia', valor: 'Mono PERC Half-Cell' }, { nome: 'Eficiência', valor: '21,5%' }, { nome: 'Garantia linear', valor: '25 anos' }],
    preco: '780.00',
  },
  {
    codigo: 'JIN-585', nome: 'Módulo Jinko Solar Tiger Neo 585W N-Type Bifacial', tipo: 'modulo', categoria: 'Módulos fotovoltaicos',
    fabricante: 'Jinko Solar', modelo: 'JKM585N-72HL4-BDV', unidade: 'un', fracionavel: false, multiploDeVenda: null, potenciaW: '585',
    degradacaoAnual: '0.004', registroInmetro: '008145/2023',
    especificacoes: [{ nome: 'Tecnologia', valor: 'N-Type TOPCon Bifacial' }, { nome: 'Eficiência', valor: '22,6%' }, { nome: 'Garantia linear', valor: '30 anos' }],
    preco: '890.00',
  },
  {
    codigo: 'TRI-555', nome: 'Módulo Trina Solar Vertex S+ 555W Monocristalino', tipo: 'modulo', categoria: 'Módulos fotovoltaicos',
    fabricante: 'Trina Solar', modelo: 'TSM-DE19.08-555W', unidade: 'un', fracionavel: false, multiploDeVenda: null, potenciaW: '555',
    degradacaoAnual: '0.0045', registroInmetro: '006812/2022',
    especificacoes: [{ nome: 'Tecnologia', valor: 'Mono Half-Cell' }, { nome: 'Eficiência', valor: '21,6%' }],
    preco: '810.00',
  },
  ...INVERSORES_GROWATT.map((item) => montarInversor('GRW', 'Growatt', item)),
  ...INVERSORES_SUNGROW.map((item) => montarInversor('SGR', 'Sungrow', item)),
  {
    codigo: 'EST-CER-1', nome: 'Estrutura de fixação telhado cerâmico (por módulo)', tipo: 'material', categoria: 'Cerâmica',
    fabricante: 'Solar Group', modelo: null, unidade: 'un', fracionavel: false, multiploDeVenda: null, potenciaW: null, degradacaoAnual: null, registroInmetro: null,
    especificacoes: [{ nome: 'Composição', valor: 'Ganchos inox 304, trilho alumínio anodizado e grampos' }], preco: '95.00',
  },
  {
    codigo: 'EST-MET-1', nome: 'Estrutura de fixação telhado metálico (por módulo)', tipo: 'material', categoria: 'Metálico',
    fabricante: 'Solar Group', modelo: null, unidade: 'un', fracionavel: false, multiploDeVenda: null, potenciaW: null, degradacaoAnual: null, registroInmetro: null,
    especificacoes: [{ nome: 'Composição', valor: 'Minitrilho alumínio e parafusos autoperfurantes EPDM' }], preco: '78.00',
  },
  {
    codigo: 'EST-FIB-1', nome: 'Estrutura de fixação telhado fibrocimento (por módulo)', tipo: 'material', categoria: 'Fibrocimento',
    fabricante: 'Solar Group', modelo: null, unidade: 'un', fracionavel: false, multiploDeVenda: null, potenciaW: null, degradacaoAnual: null, registroInmetro: null,
    especificacoes: [{ nome: 'Composição', valor: 'Parafuso estrutural com vedação EPDM e perfil alumínio' }], preco: '88.00',
  },
  {
    codigo: 'CAB-SOL-6', nome: 'Cabo solar fotovoltaico 6 mm² 1,8 kV UV', tipo: 'material', categoria: 'Cabos solares',
    fabricante: 'Conduspar', modelo: null, unidade: 'm', fracionavel: true, multiploDeVenda: '10', potenciaW: null, degradacaoAnual: null, registroInmetro: null,
    especificacoes: [{ nome: 'Bitola', valor: '6 mm²' }, { nome: 'Norma', valor: 'NBR 16612 · Dupla isolação UV' }], preco: '6.50',
  },
  {
    codigo: 'CON-MC4', nome: 'Conector solar MC4 1500V IP68 (par)', tipo: 'material', categoria: 'Conectores',
    fabricante: 'Stäubli', modelo: null, unidade: 'par', fracionavel: false, multiploDeVenda: null, potenciaW: null, degradacaoAnual: null, registroInmetro: null,
    especificacoes: [{ nome: 'Proteção', valor: 'IP68 · Macho e fêmea' }], preco: '9.50',
  },
  {
    codigo: 'STB-CC-2E', nome: 'String Box CC 1000V com DPS Classe II e Seccionadora', tipo: 'material', categoria: 'Proteção CC',
    fabricante: 'Clamper', modelo: null, unidade: 'un', fracionavel: false, multiploDeVenda: null, potenciaW: null, degradacaoAnual: null, registroInmetro: null,
    especificacoes: [{ nome: 'Entradas', valor: '2 strings · 1000 Vcc' }, { nome: 'Proteção', valor: 'DPS Classe II + chave seccionadora' }], preco: '420.00',
  },
  {
    codigo: 'DPS-CA-Q', nome: 'Kit proteção CA (Disjuntor + DPS Classe II + Quadro)', tipo: 'material', categoria: 'Quadros',
    fabricante: 'WEG / Clamper', modelo: null, unidade: 'un', fracionavel: false, multiploDeVenda: null, potenciaW: null, degradacaoAnual: null, registroInmetro: null,
    especificacoes: [{ nome: 'Composição', valor: 'Quadro sobrepor, disjuntor curva C e DPS CA' }], preco: '310.00',
  },
  {
    codigo: 'ATR-KIT', nome: 'Kit aterramento (haste cobreada + conector + cabo)', tipo: 'material', categoria: 'Hastes e conexões',
    fabricante: null, modelo: null, unidade: 'un', fracionavel: false, multiploDeVenda: null, potenciaW: null, degradacaoAnual: null, registroInmetro: null,
    especificacoes: [{ nome: 'Haste', valor: 'Alta camada 2,4 m com caixa de inspeção' }], preco: '185.00',
  },
  {
    codigo: 'MON-WIFI', nome: 'Módulo Wi-Fi de monitoramento remoto (Datalogger)', tipo: 'material', categoria: 'Dataloggers e Wi-Fi',
    fabricante: null, modelo: null, unidade: 'un', fracionavel: false, multiploDeVenda: null, potenciaW: null, degradacaoAnual: null, registroInmetro: null,
    especificacoes: [{ nome: 'Conectividade', valor: 'Wi-Fi 2,4 GHz com acompanhamento por aplicativo' }], preco: '190.00',
  },
  {
    codigo: 'SRV-PRJ', nome: 'Projeto elétrico, ART e homologação na distribuidora', tipo: 'servico', categoria: 'Projeto e homologação',
    fabricante: null, modelo: null, unidade: 'un', fracionavel: false, multiploDeVenda: null, potenciaW: null, degradacaoAnual: null, registroInmetro: null,
    especificacoes: [{ nome: 'Escopo', valor: 'Diagrama unifilar, memorial, ART e trâmite completo na concessionária' }], preco: '1450.00',
  },
  {
    codigo: 'MO-INST', nome: 'Mão de obra de instalação mecânica e elétrica', tipo: 'mao_de_obra', categoria: 'Mão de obra',
    fabricante: null, modelo: null, unidade: 'kWp', fracionavel: true, multiploDeVenda: null, potenciaW: null, degradacaoAnual: null, registroInmetro: null,
    especificacoes: [{ nome: 'Escopo', valor: 'Fixação, cabeamento CC/CA, aterramento, comissionamento e testes' }], preco: '680.00',
  },
];

const ITENS_COMUNS_DO_KIT: ItemDoKitDaAula[] = [
  { codigo: 'EST-CER-1', base: 'por_modulo', fator: '1' },
  { codigo: 'CAB-SOL-6', base: 'por_kwp', fator: '8' },
  { codigo: 'CON-MC4', base: 'por_inversor', fator: '2' },
  { codigo: 'STB-CC-2E', base: 'por_inversor', fator: '1' },
  { codigo: 'DPS-CA-Q', base: 'por_inversor', fator: '1' },
  { codigo: 'ATR-KIT', base: 'por_projeto', fator: '1' },
  { codigo: 'MON-WIFI', base: 'por_inversor', fator: '1' },
  { codigo: 'SRV-PRJ', base: 'por_projeto', fator: '1' },
  { codigo: 'MO-INST', base: 'por_kwp', fator: '1' },
];

export const KITS_DA_AULA: KitDaAula[] = [
  {
    nome: 'Kit Residencial e Comercial — Canadian 550W + Growatt',
    descricao: 'Kit completo de referência para simulação e orçamento, com módulos Canadian Solar 550W, inversores Growatt (2 a 75 kW), estrutura cerâmica, proteções, projeto e instalação.',
    padrao: true,
    itens: [
      { codigo: 'CAN-550' },
      ...INVERSORES_GROWATT.map(([kw]) => ({ codigo: `GRW-${kw}K` })),
      ...ITENS_COMUNS_DO_KIT,
    ],
  },
  {
    nome: 'Kit Premium N-Type — Jinko 585W + Sungrow',
    descricao: 'Opção premium com módulos Jinko Tiger Neo 585W N-Type bifaciais (menor degradação) e inversores Sungrow com proteção AFCI.',
    padrao: false,
    itens: [
      { codigo: 'JIN-585' },
      ...INVERSORES_SUNGROW.map(([kw]) => ({ codigo: `SGR-${kw}K` })),
      ...ITENS_COMUNS_DO_KIT,
    ],
  },
];

const TAXAS_DA_AULA: Record<string, { taxaMensal: string; parcelasMaximas?: number }> = {
  'Cartão de crédito': { taxaMensal: '0.0149', parcelasMaximas: 12 },
  'Financiamento solar': { taxaMensal: '0.0165', parcelasMaximas: 120 },
};

const NOME_DO_KIT_GENERICO = 'Kit padrão genérico';

export interface ResumoDaPreparacao {
  produtosCriados: number;
  produtosAtualizados: number;
  kitsCriados: number;
  kitPadrao: string;
  formasAtivadas: number;
}

function dadosDoProduto(produto: ProdutoDaAula, categoriaId: number): DadosDoEquipamento {
  return {
    tipo: produto.tipo, codigo: produto.codigo, nome: produto.nome, categoriaId, fabricante: produto.fabricante, modelo: produto.modelo,
    unidade: produto.unidade, fracionavel: produto.fracionavel,
    multiploDeVenda: produto.multiploDeVenda ? new Decimal(produto.multiploDeVenda) : null,
    potenciaW: produto.potenciaW ? new Decimal(produto.potenciaW) : null,
    degradacaoAnual: produto.degradacaoAnual ? new Decimal(produto.degradacaoAnual) : null,
    registroInmetro: produto.registroInmetro, especificacoes: produto.especificacoes, preco: new Decimal(produto.preco),
  };
}

async function mapearCategoriasFolha(): Promise<Map<string, number>> {
  const categorias = await listarCategorias();
  const pais = new Set(categorias.filter((categoria) => categoria.ativa && categoria.paiId !== null).map((categoria) => categoria.paiId));
  const folhas = new Map<string, number>();
  for (const categoria of categorias) {
    if (categoria.ativa && categoria.nivel >= 2 && !pais.has(categoria.id)) folhas.set(categoria.nome, categoria.id);
  }
  return folhas;
}

function encontrarExistente(lista: EquipamentoDoCatalogo[], produto: ProdutoDaAula): EquipamentoDoCatalogo | undefined {
  return lista.find((atual) => atual.codigo === produto.codigo
    || (produto.fabricante && produto.modelo && atual.tipo === produto.tipo && atual.fabricante === produto.fabricante && atual.modelo === produto.modelo));
}

async function sincronizarProdutos(): Promise<{ idsPorCodigo: Map<string, number>; criados: number; atualizados: number }> {
  const [categorias, existentes] = await Promise.all([mapearCategoriasFolha(), listarEquipamentos()]);
  const idsPorCodigo = new Map<string, number>();
  let criados = 0;
  let atualizados = 0;

  for (const produto of PRODUTOS_DA_AULA) {
    const categoriaId = categorias.get(produto.categoria);
    if (!categoriaId) throw new Error(`Categoria "${produto.categoria}" não encontrada no mercadológico. Rode npm run db:migrate.`);
    const atual = encontrarExistente(existentes, produto);
    if (atual) {
      await alterarEquipamento(atual.id, {
        nome: produto.nome, codigo: produto.codigo, categoriaId, unidade: produto.unidade,
        registroInmetro: produto.registroInmetro, especificacoes: produto.especificacoes, preco: new Decimal(produto.preco), ativo: true,
      });
      idsPorCodigo.set(produto.codigo, atual.id);
      atualizados++;
    } else {
      const novo = await cadastrarEquipamento(dadosDoProduto(produto, categoriaId));
      idsPorCodigo.set(produto.codigo, novo.id);
      criados++;
    }
  }
  return { idsPorCodigo, criados, atualizados };
}

async function sincronizarKit(definicao: KitDaAula, idsPorCodigo: Map<string, number>, existentes: { id: number; nome: string; padrao: boolean; ativo: boolean }[]) {
  let criado = false;
  let kit = existentes.find((item) => item.nome === definicao.nome);
  if (!kit) {
    const novo = await criarKit({ nome: definicao.nome, descricao: definicao.descricao });
    kit = { id: novo.id, nome: novo.nome, padrao: novo.padrao, ativo: novo.ativo };
    criado = true;
  } else if (!kit.ativo) {
    await alterarKit(kit.id, { ativo: true, descricao: definicao.descricao });
  }

  const detalhe = await detalharKit(kit.id);
  const presentes = new Set(detalhe.itens.map((item) => item.equipamento.id));
  for (const item of definicao.itens) {
    const equipamentoId = idsPorCodigo.get(item.codigo)!;
    if (presentes.has(equipamentoId)) continue;
    await incluirItem(kit.id, {
      equipamentoId, ...(item.base && { base: item.base }), ...(item.fator && { fator: new Decimal(item.fator) }),
    });
  }
  if (definicao.padrao && !kit.padrao) await alterarKit(kit.id, { padrao: true });
  return { criado, nome: definicao.nome };
}

async function ativarFormasParaAula(usuarioId: number | null): Promise<number> {
  if (usuarioId === null) return 0;
  const formas = await consultarFormas(false);
  let ativadas = 0;
  for (const forma of formas) {
    const config = TAXAS_DA_AULA[forma.nome];
    if (!config || (forma.ativa && forma.taxaMensal !== null)) continue;
    await alterarForma(forma.id, { taxaMensal: new Decimal(config.taxaMensal), ativa: true }, usuarioId);
    ativadas++;
  }
  return ativadas;
}

// Cria o administrador se o e-mail ainda não existir; se já existir, reaproveita sem erro (idempotente).
export async function garantirAdministrador(dados: { nome: string; email: string; senha: string }): Promise<{ id: number | null; email: string; criado: boolean }> {
  const email = dados.email.trim().toLowerCase();
  if (await existeUsuarioComEmail(email)) {
    const ativo = (await listarUsuariosAtivos()).find((usuario) => usuario.email === email);
    return { id: ativo?.id ?? null, email, criado: false };
  }
  const criado = await criarAdministrador({ nome: dados.nome.trim(), email, senha: dados.senha });
  return { id: criado.id, email: criado.email, criado: true };
}

// Popula produtos, kits realistas e ativa formas de pagamento para a demonstração em aula.
// Nunca cria nem altera clientes, simulações ou propostas.
export async function prepararCatalogoDeAula(usuarioId: number | null): Promise<ResumoDaPreparacao> {
  const { idsPorCodigo, criados, atualizados } = await sincronizarProdutos();
  const kitsExistentes = await consultarKits();
  let kitsCriados = 0;
  let kitPadrao = '';

  for (const definicao of KITS_DA_AULA) {
    const resultado = await sincronizarKit(definicao, idsPorCodigo, kitsExistentes);
    if (resultado.criado) kitsCriados++;
    if (definicao.padrao) kitPadrao = resultado.nome;
  }

  // O kit genérico ilustrativo deixa de aparecer como opção ativa após o kit real assumir como padrão.
  const generico = (await consultarKits()).find((kit) => kit.nome === NOME_DO_KIT_GENERICO && !kit.padrao && kit.ativo);
  if (generico) await alterarKit(generico.id, { ativo: false });

  const responsavel = usuarioId ?? (await listarUsuariosAtivos()).find((usuario) => usuario.papel === 'admin')?.id ?? null;
  const formasAtivadas = await ativarFormasParaAula(responsavel);

  return { produtosCriados: criados, produtosAtualizados: atualizados, kitsCriados, kitPadrao, formasAtivadas };
}
