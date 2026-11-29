import { chartWeeks, periodOf } from './period';

// Datas no fuso local, como o servidor trabalha.
const at = (day: number, hour = 0) => new Date(2026, 10, day, hour);

describe('períodos da plataforma', () => {
  it('conta hoje inteiro e compara com o período anterior do mesmo tamanho', () => {
    const period = periodOf(30, at(29, 15));
    expect(period.to).toEqual(at(30));
    expect(period.from).toEqual(at(0));
    expect(period.previous).toEqual(at(-30));
    expect(period.recent).toEqual(at(15, 15));
  });

  it('monta doze semanas começando na segunda, inclusive no domingo', () => {
    // 29/11/2026 é um domingo: a semana atual começou no dia 23.
    const chart = chartWeeks(at(29, 15));
    expect(chart.weeks).toHaveLength(12);
    expect(chart.weeks[11]).toBe('2026-11-23');
    expect(chart.weeks[0]).toBe('2026-09-07');
    expect(chart.to).toEqual(at(30));
  });
});
