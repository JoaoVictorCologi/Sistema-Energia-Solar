// Kit padrão dos testes. No caso de referência (Mococa, 400 kWh: 6 módulos e inversor de 3 kW), dá o mesmo resultado
// do antigo custo de referência: (6 × R$ 1.000 + R$ 1.980 + R$ 3.020) × 1,20 = R$ 13.200, e a troca do inversor custa R$ 1.980.
import { Decimal } from 'decimal.js';
import type { EquipamentoDoCatalogo } from '../../repositories/equipamentosRepository.ts';
import type { ItemDoKit, KitGravado } from '../../repositories/kitsRepository.ts';

const POTENCIAS_KW = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 50, 75];

export function equipamentoDeTeste(dados: Partial<EquipamentoDoCatalogo> & Pick<EquipamentoDoCatalogo, 'id' | 'tipo'>): EquipamentoDoCatalogo {
  return {
    codigo: null, nome: `Produto ${dados.id}`, categoriaId: 1, fabricante: null, modelo: null, unidade: 'un', fracionavel: false, multiploDeVenda: null, potenciaW: null,
    degradacaoAnual: null, registroInmetro: null, especificacoes: [], preco: new Decimal(100), ativo: true, ...dados,
  };
}

export const KIT_PADRAO_DE_TESTE: KitGravado = { id: 1, nome: 'Kit de teste', descricao: null, padrao: true, ativo: true };

export const ITENS_DO_KIT_DE_TESTE: ItemDoKit[] = [
  {
    id: 1, base: 'dimensionamento', fator: new Decimal(1),
    equipamento: equipamentoDeTeste({ id: 100, tipo: 'modulo', nome: 'Módulo 550 W', fabricante: 'Teste', modelo: 'M550', potenciaW: new Decimal(550), preco: new Decimal(1000) }),
  },
  ...POTENCIAS_KW.map((kw, indice) => ({
    id: 10 + indice, base: 'dimensionamento' as const, fator: new Decimal(1),
    equipamento: equipamentoDeTeste({
      id: 200 + kw, tipo: 'inversor', nome: `Inversor ${kw} kW`, fabricante: 'Teste', modelo: `I${kw}`, potenciaW: new Decimal(kw * 1000), preco: new Decimal(660 * kw),
    }),
  })),
  {
    id: 50, base: 'por_projeto', fator: new Decimal(1),
    equipamento: equipamentoDeTeste({ id: 300, tipo: 'servico', nome: 'Instalação de teste', preco: new Decimal(3020) }),
  },
];
