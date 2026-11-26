import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { dimensionar } from '../../motor/dimensionamento.ts';
import { fracao, kwh } from '../../motor/tipos.ts';

const doze = <T>(valor: T): T[] => Array.from({ length: 12 }, () => valor);

// Exemplo resolvido: 400 kWh por mês, HSP 5,0 o ano todo, PR 0,78, módulo de 550 W.
const EXEMPLO = {
  consumoMensal: doze(kwh(400)),
  hspMensal: doze(new Decimal(5)),
  performanceRatio: fracao('0.78'),
  coberturaAlvo: fracao('1'),
  potenciaModuloW: new Decimal(550),
  inversoresKw: [new Decimal(3)],
  // Monofásico, simultaneidade 0,30 e Fio B a 60%: 0,6 × 0,20 ÷ 0,75 = 0,16 da tarifa cheia.
  consumoMinimo: kwh(30),
  simultaneidade: fracao('0.30'),
  fracaoDoFioB: fracao('0.16'),
};

describe('dimensionamento', () => {
  it('exemplo resolvido → 7 módulos, 3,85 kWp, inversor de 3 kW, razão 1,283', () => {
    const resultado = dimensionar(EXEMPLO);

    expect(resultado.kwpAlvo.toDecimalPlaces(3).toString()).toBe('3.372');
    expect(resultado.numeroModulos).toBe(7);
    expect(resultado.kwpInstalado.toString()).toBe('3.85');
    expect(resultado.inversorKw?.toString()).toBe('3');
    expect(resultado.razaoCcCa?.toDecimalPlaces(3).toString()).toBe('1.283');
    expect(resultado.alertas).toEqual([]);
  });

  it('escolhe o menor inversor com razão entre 1,15 e 1,35', () => {
    const resultado = dimensionar({ ...EXEMPLO, inversoresKw: [5, 2, 3, 4].map((kw) => new Decimal(kw)) });

    expect(resultado.inversorKw?.toString()).toBe('3');
  });

  it('sem inversor na faixa, usa o de razão mais próxima da faixa e avisa abaixo de 1,00', () => {
    // 3,85 ÷ 2 = 1,925 (0,575 acima da faixa); 3,85 ÷ 5 = 0,77 (0,38 abaixo).
    const resultado = dimensionar({ ...EXEMPLO, inversoresKw: [new Decimal(2), new Decimal(5)] });

    expect(resultado.inversorKw?.toString()).toBe('5');
    expect(resultado.alertas.map((alerta) => alerta.codigo)).toEqual(['RAZAO_CC_CA_FORA_DA_FAIXA']);
  });

  it('razão acima de 1,40 também avisa a perda por ceifamento', () => {
    const resultado = dimensionar({ ...EXEMPLO, inversoresKw: [new Decimal(2)] });

    expect(resultado.razaoCcCa?.toString()).toBe('1.925');
    expect(resultado.alertas.map((alerta) => alerta.codigo)).toEqual(['RAZAO_CC_CA_FORA_DA_FAIXA', 'CEIFAMENTO']);
    expect(resultado.alertas[0].mensagem).toBe('Razão CC/CA de 1,93, fora da faixa de 1,00 a 1,40.');
  });

  it('fora da faixa de escolha, mas entre 1,00 e 1,40: usa o mais próximo e não avisa', () => {
    // 3,85 ÷ 3,5 = 1,10 e 3,85 ÷ 2,8 = 1,375: aceitáveis na prática.
    for (const inversorKw of ['3.5', '2.8']) {
      const resultado = dimensionar({ ...EXEMPLO, inversoresKw: [new Decimal(inversorKw)] });

      expect(resultado.inversorKw?.toString()).toBe(inversorKw);
      expect(resultado.alertas).toEqual([]);
    }
  });

  it('acima de 75 kW de inversor, ou de 105 kWp de módulos, avisa que deixou de ser microgeração', () => {
    const codigos = (consumo: number, inversoresKw: number[]) => dimensionar({ ...EXEMPLO, consumoMensal: doze(kwh(consumo)), inversoresKw: inversoresKw.map((kw) => new Decimal(kw)) })
      .alertas.map((alerta) => alerta.codigo);

    // 20.000 kWh por mês pedem cerca de 171 kWp: nem o inversor de 75 kW atende sem ceifamento (75 × 1,40 = 105 kWp).
    expect(codigos(20000, [125])).toContain('ACIMA_DA_MICROGERACAO');
    expect(codigos(20000, [75])).toContain('ACIMA_DA_MICROGERACAO');
    // 11.000 kWh pedem 92,95 kWp: com 75 kW, razão 1,24, ainda microgeração.
    expect(codigos(11000, [75])).not.toContain('ACIMA_DA_MICROGERACAO');
    expect(dimensionar(EXEMPLO).alertas).toEqual([]);
  });

  describe('alvo compensável: com o mínimo da ligação como piso da fatura', () => {
    const TRIFASICO = { ...EXEMPLO, consumoMinimo: kwh(100) };

    it('no monofásico de 400 kWh, o alvo é o consumo inteiro', () => {
      // 370 ÷ (1 − 0,16 × 0,70) = 416,67, acima de 400: vale o consumo.
      const resultado = dimensionar(EXEMPLO);

      expect(resultado.consumoCompensavelAnual.toString()).toBe('4800');
      expect(resultado.alertas).toEqual([]);
    });

    it('no trifásico de 400 kWh, o alvo é o que a conta compensa, e o aviso explica a cobertura menor', () => {
      // 300 ÷ 0,888 = 337,84 kWh por mês; 4.054,05 no ano pedem 2,848 kWp: 6 módulos, em vez de 7.
      const resultado = dimensionar(TRIFASICO);

      expect(resultado.consumoCompensavelAnual.toDecimalPlaces(2).toString()).toBe('4054.05');
      expect(resultado.numeroModulos).toBe(6);
      expect(resultado.alertas.map((alerta) => alerta.codigo)).toEqual(['LIMITADO_PELO_MINIMO']);
    });

    it('sem Fio B (regra antiga), o alvo é o consumo menos o mínimo', () => {
      const resultado = dimensionar({ ...TRIFASICO, fracaoDoFioB: fracao(0) });

      expect(resultado.consumoCompensavelAnual.toString()).toBe('3600');
    });

    it('consumo abaixo do mínimo: alvo zero, mas ao menos 1 módulo, e quem avisa é o alerta do consumo', () => {
      const resultado = dimensionar({ ...TRIFASICO, consumoMensal: doze(kwh(80)) });

      expect(resultado.consumoCompensavelAnual.isZero()).toBe(true);
      expect(resultado.numeroModulos).toBe(1);
      expect(resultado.kwpInstalado.toString()).toBe('0.55');
      expect(resultado.alertas.map((alerta) => alerta.codigo)).not.toContain('LIMITADO_PELO_MINIMO');
    });

    it('com a quantidade fixada pela equipe, não avisa do alvo', () => {
      const resultado = dimensionar({ ...TRIFASICO, numeroFixoDeModulos: 10 });

      expect(resultado.numeroModulos).toBe(10);
      expect(resultado.alertas.map((alerta) => alerta.codigo)).not.toContain('LIMITADO_PELO_MINIMO');
    });
  });

  it('sem inversores, não escolhe nenhum e avisa', () => {
    const resultado = dimensionar({ ...EXEMPLO, inversoresKw: [] });

    expect(resultado.inversorKw).toBeNull();
    expect(resultado.alertas.map((alerta) => alerta.codigo)).toEqual(['SEM_INVERSOR_COMPATIVEL']);
  });

  it('cobertura de 50% pede metade da potência', () => {
    const resultado = dimensionar({ ...EXEMPLO, coberturaAlvo: fracao('0.5') });

    expect(resultado.kwpAlvo.toDecimalPlaces(3).toString()).toBe('1.686');
    expect(resultado.numeroModulos).toBe(4);
  });

  it('área limita os módulos: fica no máximo e avisa', () => {
    const resultado = dimensionar({ ...EXEMPLO, numeroMaximoDeModulos: 4 });

    expect(resultado.numeroModulos).toBe(4);
    expect(resultado.kwpInstalado.toString()).toBe('2.2');
    expect(resultado.alertas.map((alerta) => alerta.codigo)).toContain('AREA_INSUFICIENTE');
  });

  it('área que comporta o necessário não muda nada', () => {
    const resultado = dimensionar({ ...EXEMPLO, numeroMaximoDeModulos: 20 });

    expect(resultado.numeroModulos).toBe(7);
    expect(resultado.alertas).toEqual([]);
  });

  it('quantidade definida na revisão do operador vale sobre o cálculo', () => {
    expect(dimensionar({ ...EXEMPLO, numeroFixoDeModulos: 9 }).numeroModulos).toBe(9);
  });
});
