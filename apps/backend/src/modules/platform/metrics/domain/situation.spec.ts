import { situationOf } from './situation';

const base = {
  status: 'ACTIVE',
  courts: 2,
  pricedCourts: 1,
  totalReservations: 5,
  recentReservations: 1,
};

describe('situação do cliente', () => {
  it.each([
    ['ativa', {}, 'ACTIVE'],
    ['sem reserva recente', { recentReservations: 0 }, 'STALLED'],
    ['sem quadra', { courts: 0 }, 'INCOMPLETE'],
    ['sem preço em nenhuma quadra', { pricedCourts: 0 }, 'INCOMPLETE'],
    [
      'nunca reservou',
      { totalReservations: 0, recentReservations: 0 },
      'INCOMPLETE',
    ],
    [
      'suspensa mesmo incompleta',
      { status: 'SUSPENDED', courts: 0 },
      'SUSPENDED',
    ],
  ])('%s', (_name, change, expected) => {
    expect(situationOf({ ...base, ...change })).toBe(expected);
  });
});
