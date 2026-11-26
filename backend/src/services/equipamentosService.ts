// Cadastro de produtos e serviços usado nos orçamentos e nos kits.
import { ErroHttp } from '../middlewares/erros.ts';
import {
  atualizarEquipamento, buscarEquipamento, inserirEquipamento, listarEquipamentos, type DadosDoEquipamento, type EquipamentoDoCatalogo, type FiltroDeEquipamentos,
  type MudancaDoEquipamento,
} from '../repositories/equipamentosRepository.ts';
import { ehDeGeracao } from './equipamentosDeGeracao.ts';
import { conferirSaidaDoKitPadrao } from './kitsService.ts';
import { conferirCategoriaDoProduto } from './mercadologicoService.ts';

export function comoEquipamentoDaApi(equipamento: EquipamentoDoCatalogo) {
  return {
    id: equipamento.id, tipo: equipamento.tipo, codigo: equipamento.codigo, nome: equipamento.nome, categoriaId: equipamento.categoriaId,
    fabricante: equipamento.fabricante, modelo: equipamento.modelo, unidade: equipamento.unidade, fracionavel: equipamento.fracionavel,
    multiploDeVenda: equipamento.multiploDeVenda?.toNumber() ?? null, potenciaW: equipamento.potenciaW?.toNumber() ?? null,
    degradacaoAnual: equipamento.degradacaoAnual?.toNumber() ?? null, registroInmetro: equipamento.registroInmetro,
    especificacoes: equipamento.especificacoes, preco: equipamento.preco.toNumber(), ativo: equipamento.ativo,
  };
}

function duplicado(): ErroHttp {
  return new ErroHttp(409, 'EQUIPAMENTO_DUPLICADO', 'Já existe um produto com este código, ou com o mesmo tipo, fabricante e modelo.');
}

export async function consultarCatalogo(filtro: FiltroDeEquipamentos = {}) {
  return (await listarEquipamentos(filtro)).map(comoEquipamentoDaApi);
}

export async function cadastrarEquipamento(dados: DadosDoEquipamento) {
  await conferirCategoriaDoProduto(dados.categoriaId);
  const equipamento = await inserirEquipamento(dados);
  if (!equipamento) throw duplicado();
  return comoEquipamentoDaApi(equipamento);
}

// Módulo e inversor seguem o dimensionamento: vão em quantidade inteira, sem múltiplo de venda.
async function conferirQuantidadeDeGeracao(id: number, mudanca: MudancaDoEquipamento): Promise<void> {
  const campo = mudanca.fracionavel ? 'fracionavel' : mudanca.multiploDeVenda ? 'multiploDeVenda' : undefined;
  if (!campo) return;
  const atual = await buscarEquipamento(id);
  if (atual && ehDeGeracao(atual)) {
    throw new ErroHttp(400, 'ENTRADA_INVALIDA', 'Dados inválidos. Confira os campos.', { [campo]: 'Módulo e inversor vão em quantidade inteira, pelo dimensionamento.' });
  }
}

// Preço novo vale a partir do próximo cálculo: o rascunho acompanha, e o orçamento enviado guarda o preço do envio.
export async function alterarEquipamento(id: number, mudanca: MudancaDoEquipamento) {
  await conferirQuantidadeDeGeracao(id, mudanca);
  if (mudanca.categoriaId !== undefined) await conferirCategoriaDoProduto(mudanca.categoriaId);
  if (mudanca.ativo === false) await conferirSaidaDoKitPadrao(id);
  const equipamento = await atualizarEquipamento(id, mudanca);
  if (equipamento === null) throw duplicado();
  if (!equipamento) throw new ErroHttp(404, 'EQUIPAMENTO_NAO_ENCONTRADO', 'Produto não encontrado.');
  return comoEquipamentoDaApi(equipamento);
}
