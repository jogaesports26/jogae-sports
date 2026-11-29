/** Sem reserva neste intervalo (nem marcada para depois), a arena conta como parada. */
export const STALLED_AFTER_DAYS = 14;
export const WEEKS_IN_CHART = 12;

const startOfDay = (date: Date) => {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  return day;
};
const addDays = (date: Date, days: number) => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};
const isoDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * Últimos `days` dias, contando hoje inteiro, e o período anterior do mesmo tamanho.
 * Datas no fuso do servidor (America/Sao_Paulo).
 */
export function periodOf(days: number, now = new Date()) {
  const to = addDays(startOfDay(now), 1);
  const from = addDays(to, -days);
  return {
    now,
    from,
    to,
    previous: addDays(from, -days),
    recent: addDays(now, -STALLED_AFTER_DAYS),
  };
}

/** As últimas semanas (segunda a domingo), incluindo a atual. */
export function chartWeeks(now = new Date()) {
  const today = startOfDay(now);
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  const first = addDays(monday, -7 * (WEEKS_IN_CHART - 1));
  return {
    from: first,
    to: addDays(monday, 7),
    weeks: Array.from({ length: WEEKS_IN_CHART }, (_, i) =>
      isoDay(addDays(first, 7 * i)),
    ),
  };
}
