/** Minutos de funcionamento no período, pela soma das faixas de preço de cada dia. */
export function calculateAvailableMinutes(
  courts: {
    priceRules: {
      dayOfWeek: number;
      startMinute: number;
      endMinute: number;
    }[];
  }[],
  start: Date,
  end: Date,
) {
  const minutesByDayOfWeek = new Map<number, number>();
  for (const court of courts) {
    for (const rule of court.priceRules) {
      const duration = rule.endMinute - rule.startMinute;
      minutesByDayOfWeek.set(
        rule.dayOfWeek,
        (minutesByDayOfWeek.get(rule.dayOfWeek) ?? 0) + duration,
      );
    }
  }

  let totalMinutes = 0;
  for (
    const cursor = new Date(start);
    cursor < end;
    cursor.setDate(cursor.getDate() + 1)
  ) {
    totalMinutes += minutesByDayOfWeek.get(cursor.getDay()) ?? 0;
  }

  return totalMinutes;
}
