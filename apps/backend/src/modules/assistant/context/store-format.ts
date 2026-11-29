import { hourLabel } from '../../booking/domain/availability';

const DAY_NAMES = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** [1,2,3,4,5,6] -> "seg a sáb"; [0] -> "dom"; [1,3] -> "seg, qua". */
function dayRange(days: number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  const consecutive = sorted.every(
    (d, i) => i === 0 || d === sorted[i - 1] + 1,
  );
  if (sorted.length >= 3 && consecutive) {
    return `${DAY_NAMES[sorted[0]]} a ${DAY_NAMES[sorted[sorted.length - 1]]}`;
  }
  return sorted.map((d) => DAY_NAMES[d]).join(', ');
}

type RuleLike = {
  dayOfWeek?: number;
  startMinute?: number;
  endMinute?: number;
  pricePerHour: unknown;
};

/** Horário de funcionamento (derivado das regras de preço de todas as quadras ativas). */
export function openingHoursLines(rules: RuleLike[]): string[] {
  const perDay = new Map<number, [number, number]>();
  for (const r of rules) {
    if (r.dayOfWeek == null || r.startMinute == null || r.endMinute == null)
      continue;
    const cur = perDay.get(r.dayOfWeek);
    perDay.set(
      r.dayOfWeek,
      cur
        ? [Math.min(cur[0], r.startMinute), Math.max(cur[1], r.endMinute)]
        : [r.startMinute, r.endMinute],
    );
  }
  const byWindow = new Map<string, number[]>();
  for (const [day, [start, end]] of perDay) {
    const key = `${start}-${end}`;
    byWindow.set(key, [...(byWindow.get(key) ?? []), day]);
  }
  return [...byWindow.entries()].map(([key, days]) => {
    const [start, end] = key.split('-').map(Number);
    return `${dayRange(days)}: das ${hourLabel(start)} às ${hourLabel(end)}`;
  });
}

/** Faixas de preço de uma quadra: "seg a sáb 8h-17h R$ 60,00". */
export function priceTierLines(rules: RuleLike[]): string[] {
  const groups = new Map<string, number[]>();
  for (const r of rules) {
    if (r.dayOfWeek == null || r.startMinute == null || r.endMinute == null)
      continue;
    const key = `${r.startMinute}|${r.endMinute}|${Number(r.pricePerHour)}`;
    groups.set(key, [...(groups.get(key) ?? []), r.dayOfWeek]);
  }
  return [...groups.entries()].map(([key, days]) => {
    const [start, end, price] = key.split('|').map(Number);
    return `${dayRange(days)} ${hourLabel(start)}-${hourLabel(end)} R$ ${price.toFixed(2)}`;
  });
}
