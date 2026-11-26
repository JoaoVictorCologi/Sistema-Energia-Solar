// Meses contados como no histórico da conta de luz: do mais recente para trás, no horário de São Paulo.

export interface MesDoAno {
  ano: number;
  mes: number;
}

const anoEMes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' });

// 'AAAA-MM' é o formato da API.
export function lerMes(texto: string): MesDoAno {
  const [ano, mes] = texto.split('-').map(Number);
  return { ano, mes };
}

export function escreverMes({ ano, mes }: MesDoAno): string {
  return `${ano}-${String(mes).padStart(2, '0')}`;
}

// Posição 0 = o mês dado; cada posição seguinte é um mês mais antigo.
export function mesesParaTras({ ano, mes }: MesDoAno, quantidade: number): MesDoAno[] {
  return Array.from({ length: quantidade }, (_, recuo) => {
    const indice = ano * 12 + (mes - 1) - recuo;
    return { ano: Math.floor(indice / 12), mes: (indice % 12) + 1 };
  });
}

// A conta pode ser do mês atual ou de um dos 12 anteriores: é o prazo que a API aceita.
export function mesesPossiveisDaConta(instante: Date = new Date()): string[] {
  return mesesParaTras(lerMes(anoEMes.format(instante)), 13).map(escreverMes);
}
