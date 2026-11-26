// Uma interface por tabela do núcleo, com os tipos que o driver pg devolve.
// Colunas numeric chegam como texto (`string`): o repository converte para Decimal antes de devolver.
// Colunas date chegam como texto 'AAAA-MM-DD', por configuração da conexão.

export type Papel = 'admin' | 'gestor' | 'operador';

export interface Usuario {
  id: number;
  nome: string;
  email: string;
  senha_hash: string;
  papel: Papel;
  ativo: boolean;
  sessoes_validas_desde: Date | null;
  criado_em: Date;
  atualizado_em: Date;
}

export interface Municipio {
  id: number;
  codigo_ibge: number;
  nome: string;
  uf: string;
  criado_em: Date;
  atualizado_em: Date;
}

export interface Distribuidora {
  id: number;
  sigla: string;
  cnpj: string;
  nome: string;
  criado_em: Date;
  atualizado_em: Date;
}

export type StatusDaImportacao = 'executando' | 'sucesso' | 'sem_alteracao' | 'erro';

export interface Importacao {
  id: number;
  tipo: string;
  status: StatusDaImportacao;
  iniciada_em: Date;
  finalizada_em: Date | null;
  versao_da_fonte: string | null;
  linhas_gravadas: number;
  mensagem: string | null;
  criado_em: Date;
  atualizado_em: Date;
}

export interface Tarifa {
  id: number;
  distribuidora_id: number;
  subgrupo: string;
  modalidade: string;
  classe: string;
  subclasse: string;
  te_rs_kwh: string;
  tusd_rs_kwh: string;
  fio_b_rs_kwh: string | null;
  inicio_vigencia: string;
  fim_vigencia: string | null;
  importacao_id: number | null;
  criado_em: Date;
  atualizado_em: Date;
}

export interface IrradiacaoMunicipio {
  id: number;
  codigo_ibge: number;
  hsp_anual: string;
  hsp_jan: string;
  hsp_fev: string;
  hsp_mar: string;
  hsp_abr: string;
  hsp_mai: string;
  hsp_jun: string;
  hsp_jul: string;
  hsp_ago: string;
  hsp_set: string;
  hsp_out: string;
  hsp_nov: string;
  hsp_dez: string;
  criado_em: Date;
  atualizado_em: Date;
}

export interface IndicadorEconomico {
  id: number;
  serie: number;
  data: string;
  valor: string;
  importacao_id: number | null;
  criado_em: Date;
  atualizado_em: Date;
}

export interface CepCache {
  id: number;
  cep: string;
  codigo_ibge: number;
  criado_em: Date;
  atualizado_em: Date;
}

export type ContatoPreferido = 'whatsapp' | 'telefone' | 'email';
export type MelhorHorario = 'manha' | 'tarde' | 'noite';

export interface Cliente {
  id: number;
  nome: string;
  email: string;
  telefone: string;
  cep: string;
  aceite_em: Date;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  contato_preferido: ContatoPreferido | null;
  melhor_horario: MelhorHorario | null;
  autoriza_calibracao: boolean;
  criado_em: Date;
  atualizado_em: Date;
}

export interface Simulacao {
  id: number;
  codigo: string;
  cep: string;
  codigo_ibge: number;
  tarifa_id: number;
  irradiacao_id: number;
  versao_parametros: string;
  cliente_id: number | null;
  entrada: unknown;
  resultado: unknown;
  criado_em: Date;
  atualizado_em: Date;
}

// Módulo e inversor entram no dimensionamento; material, serviço e mão de obra, só no preço.
export type TipoDeEquipamento = 'modulo' | 'inversor' | 'material' | 'servico' | 'mao_de_obra';

export interface EspecificacaoDoProduto {
  nome: string;
  valor: string;
}

// Qualquer produto ou serviço do cadastro. Fabricante, modelo e potência são obrigatórios só em módulo e inversor.
export interface Equipamento {
  id: number;
  tipo: TipoDeEquipamento;
  codigo: string | null;
  nome: string;
  categoria_id: number;
  fabricante: string | null;
  modelo: string | null;
  // Texto livre do cadastro (un, m, rolo, kWp…). fracionavel diz se a quantidade aceita casas decimais.
  unidade: string;
  fracionavel: boolean;
  multiplo_venda: string | null;
  potencia_w: string | null;
  degradacao_anual: string | null;
  registro_inmetro: string | null;
  especificacoes: EspecificacaoDoProduto[];
  preco: string;
  ativo: boolean;
  criado_em: Date;
  atualizado_em: Date;
}

// Mercadológico: departamento (nível 1), categoria (2) e subcategoria (3).
export interface CategoriaProduto {
  id: number;
  pai_id: number | null;
  nivel: number;
  nome: string;
  ativa: boolean;
  criado_em: Date;
  atualizado_em: Date;
}

export interface Kit {
  id: number;
  nome: string;
  descricao: string | null;
  padrao: boolean;
  ativo: boolean;
  criado_em: Date;
  atualizado_em: Date;
}

export type BaseDoItemDoKit = 'dimensionamento' | 'por_projeto' | 'por_modulo' | 'por_kwp' | 'por_inversor';

export interface KitItem {
  id: number;
  kit_id: number;
  equipamento_id: number;
  base: BaseDoItemDoKit;
  fator: string;
  criado_em: Date;
  atualizado_em: Date;
}

export type StatusDaProposta = 'rascunho' | 'enviada' | 'aceita' | 'recusada';

export interface Proposta {
  id: number;
  cliente_id: number;
  simulacao_id: number;
  status: StatusDaProposta;
  investimento: string;
  valida_ate: string;
  snapshot: unknown;
  versao: number;
  proposta_raiz_id: number | null;
  observacoes: string | null;
  escolhas: unknown;
  criada_por: number | null;
  criado_em: Date;
  atualizado_em: Date;
}

export interface MunicipioDistribuidora {
  id: number;
  codigo_ibge: number;
  distribuidora_id: number;
  conjuntos: number;
  sugerida: boolean;
  importacao_id: number | null;
  criado_em: Date;
  atualizado_em: Date;
}

// Como a mão de obra aparece ao cliente: como item, embutida no valor de cada item ou só no total.
export type MaoDeObraNoOrcamento = 'item' | 'nos_itens' | 'no_total';

export interface ConfiguracaoComercial {
  id: number;
  margem: string;
  mao_de_obra_no_orcamento: MaoDeObraNoOrcamento;
  validade_dias: number;
  limite_desconto: string;
  alterado_por: number | null;
  criado_em: Date;
  atualizado_em: Date;
}

export type TipoDePagamento = 'avista' | 'parcelado' | 'financiado';

export interface FormaPagamento {
  id: number;
  tipo: TipoDePagamento;
  nome: string;
  taxa_mensal: string | null;
  parcelas_minimas: number;
  parcelas_maximas: number;
  entrada_minima: string;
  carencia_maxima_dias: number;
  desconto_avista: string;
  ativa: boolean;
  alterado_por: number | null;
  criado_em: Date;
  atualizado_em: Date;
}

export type TipoDeAjuste = 'desconto' | 'acrescimo';
export type ModoDoAjuste = 'valor' | 'percentual';

export interface PropostaAjuste {
  id: number;
  proposta_id: number;
  tipo: TipoDeAjuste;
  descricao: string;
  modo: ModoDoAjuste;
  valor: string;
  justificativa: string | null;
  criado_por: number | null;
  criado_em: Date;
  atualizado_em: Date;
}

export interface PropostaCondicao {
  id: number;
  proposta_id: number;
  forma_pagamento_id: number;
  nome: string;
  tipo: TipoDePagamento;
  taxa_mensal: string;
  desconto_avista: string;
  entrada_minima: string;
  entrada: string | null;
  parcelas: number;
  carencia_dias: number;
  criado_por: number | null;
  criado_em: Date;
  atualizado_em: Date;
}

export interface PropostaEvento {
  id: number;
  proposta_id: number;
  usuario_id: number | null;
  tipo: string;
  descricao: string;
  justificativa: string | null;
  criado_em: Date;
  atualizado_em: Date;
}

export type NomeDaBandeira = 'verde' | 'amarela' | 'vermelha_p1' | 'vermelha_p2' | 'escassez_hidrica';

export interface BandeiraTarifaria {
  id: number;
  // 'AAAA-MM-01'
  competencia: string;
  nome: NomeDaBandeira;
  adicional_rs_kwh: string;
  importacao_id: number | null;
  criado_em: Date;
  atualizado_em: Date;
}

export type OrigemDoItem = 'kit' | 'manual';

export interface PropostaItem {
  id: number;
  proposta_id: number;
  equipamento_id: number;
  origem: OrigemDoItem;
  base: BaseDoItemDoKit | null;
  fator: string | null;
  quantidade: string | null;
  criado_por: number | null;
  criado_em: Date;
  atualizado_em: Date;
}
