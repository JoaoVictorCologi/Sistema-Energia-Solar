// Módulo e inversor são os produtos que entram no dimensionamento; os outros entram só no preço.
import type { EquipamentoDeGeracao, EquipamentoDoCatalogo } from '../repositories/equipamentosRepository.ts';

export function ehDeGeracao(equipamento: EquipamentoDoCatalogo): equipamento is EquipamentoDeGeracao {
  return (equipamento.tipo === 'modulo' || equipamento.tipo === 'inversor') && equipamento.potenciaW !== null;
}
