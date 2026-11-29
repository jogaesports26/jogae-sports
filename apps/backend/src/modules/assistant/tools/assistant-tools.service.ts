import { Injectable, Logger } from '@nestjs/common';
import {
  WeatherService,
  type DayForecast,
} from '../../../integrations/weather/weather.service';
import {
  freeWindows,
  hourLabel,
  priceForWindow,
  quoteRange,
} from '../../booking/domain/availability';
import { AvailabilityService } from '../../booking/usecases/availability.service';
import { BOOKING_WINDOW_DAYS } from '../booking-window';
import {
  AVAILABILITY_TOOL,
  PRICE_TOOL,
  WEATHER_TOOL,
  type ToolDefinition,
} from './definitions';

const DAY_MS = 24 * 60 * 60 * 1000;

function money(value: number): string {
  return `R$ ${value.toFixed(2).replace('.', ',')}`;
}

/** Compara esporte e nome sem acento, caixa ou sublinhado. */
function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/_/g, ' ')
    .toLowerCase();
}

/** Executa o que a IA pede (horários, preço e previsão) e responde em texto. */
@Injectable()
export class AssistantToolsService {
  private readonly logger = new Logger(AssistantToolsService.name);

  constructor(
    private readonly availability: AvailabilityService,
    private readonly weather: WeatherService,
  ) {}

  /** Ferramentas oferecidas à IA: horários (sempre que há estabelecimento) e previsão do tempo (se ligada). */
  definitions(slug?: string): ToolDefinition[] {
    if (!slug) return [];
    const defs: ToolDefinition[] = [AVAILABILITY_TOOL, PRICE_TOOL];
    if (this.weather.enabled) defs.push(WEATHER_TOOL);
    return defs;
  }

  /** Executa uma ferramenta pedida pela IA. Nunca lança: o erro volta como texto para a IA explicar. */
  async run(
    slug: string | undefined,
    name: string,
    rawArgs: unknown,
  ): Promise<string> {
    if (!slug || !this.definitions(slug).some((t) => t.name === name)) {
      return 'Ferramenta indisponível.';
    }
    try {
      const args =
        typeof rawArgs === 'string'
          ? (JSON.parse(rawArgs || '{}') as Record<string, unknown>)
          : ((rawArgs ?? {}) as Record<string, unknown>);
      if (name === WEATHER_TOOL.name) {
        return await this.weatherSummary(
          typeof args.data === 'string' ? args.data : '',
          typeof args.hora === 'number' ? args.hora : undefined,
        );
      }
      if (name === PRICE_TOOL.name) {
        return await this.priceQuote(
          slug,
          typeof args.data === 'string' ? args.data : '',
          typeof args.inicio === 'string' ? args.inicio : '',
          Number(args.duracao_minutos),
          typeof args.esporte === 'string' ? args.esporte : undefined,
        );
      }
      return await this.freeSlots(
        slug,
        typeof args.data === 'string' ? args.data : '',
        typeof args.esporte === 'string' ? args.esporte : undefined,
      );
    } catch (error) {
      this.logger.warn('Falha na ferramenta de horários', error as Error);
      return 'Não consegui consultar a agenda agora. Peça para a pessoa abrir a quadra no site e escolher o dia.';
    }
  }

  /** Resumo da previsão (Open-Meteo) de um dia, em texto para a IA. */
  async weatherSummary(date: string, hour?: number): Promise<string> {
    if (!this.weather.enabled) return 'Previsão do tempo indisponível.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return 'Data inválida: informe no formato AAAA-MM-DD.';
    }
    const days: DayForecast[] = (await this.weather.forecast()).days;
    const day = days.find((d) => d.date === date);
    if (!day) return 'Sem previsão para essa data (só há de hoje até 7 dias).';
    const play = day.hours.filter((h) => h.hour >= 6 && h.hour <= 22);
    const pick =
      hour != null ? day.hours.find((h) => h.hour === hour) : undefined;
    const temps = play.map((h) => h.temperature);
    const rain = Math.max(...play.map((h) => h.rainChance));
    const wind = Math.max(...play.map((h) => h.wind));
    const uv = Math.max(...play.map((h) => h.uv));
    const lines = [
      `Previsão para ${date} (6h às 22h, fonte Open-Meteo; é uma estimativa): temperatura de ${Math.min(...temps)} a ${Math.max(...temps)} °C, chance máxima de chuva ${rain}%, vento até ${wind} km/h, índice UV até ${uv}.`,
    ];
    if (pick) {
      lines.push(
        `Às ${pick.hour}h: ${pick.temperature} °C, chuva ${pick.rainChance}%, vento ${pick.wind} km/h, UV ${pick.uv}, ${pick.rating === 'good' ? 'bom para jogar' : 'atenção (chuva acima de 40%, vento acima de 30 km/h ou UV 8 ou mais)'}.`,
      );
    }
    return lines.join('\n');
  }

  /** Agenda do dia das quadras ativas (preços e ocupações). Texto = motivo para não consultar. */
  private async dayAgenda(slug: string, date: string, sport?: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return 'Data inválida: informe no formato AAAA-MM-DD.';
    }
    const dayStart = new Date(`${date}T00:00:00`);
    if (Number.isNaN(dayStart.getTime())) return 'Data inválida.';
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diffDays = Math.round(
      (dayStart.getTime() - today.getTime()) / DAY_MS,
    );
    if (diffDays < 0) return 'Essa data já passou.';
    if (diffDays > BOOKING_WINDOW_DAYS) {
      return `Só é possível consultar e reservar de hoje até ${BOOKING_WINDOW_DAYS} dias à frente.`;
    }

    const wanted = sport ? normalize(sport) : '';
    const courts = (await this.availability.courtsOfDay(slug, dayStart)).filter(
      (court) =>
        !wanted || normalize(`${court.sport} ${court.name}`).includes(wanted),
    );
    if (!courts.length) {
      return wanted
        ? `Nenhuma quadra ativa de "${sport}" neste estabelecimento.`
        : 'Nenhuma quadra ativa neste estabelecimento.';
    }

    const now = new Date();
    const nowMinute =
      diffDays === 0 ? now.getHours() * 60 + now.getMinutes() : undefined;
    return { courts, nowMinute };
  }

  /** Horários livres das quadras ativas do estabelecimento em um dia (texto para a IA). */
  async freeSlots(slug: string, date: string, sport?: string): Promise<string> {
    const agenda = await this.dayAgenda(slug, date, sport);
    if (typeof agenda === 'string') return agenda;

    const lines = agenda.courts.map((court) => {
      const { rules, busy, minDuration } = court;
      if (!rules.length)
        return `${court.name} (${court.sport}): não abre neste dia.`;
      const windows = freeWindows({
        rules,
        busy,
        minDuration,
        nowMinute: agenda.nowMinute,
      });
      if (!windows.length) {
        return `${court.name} (${court.sport}): sem horários livres neste dia.`;
      }
      const parts = windows.map((w) => {
        const price = priceForWindow(rules, w);
        return `das ${hourLabel(w.start)} às ${hourLabel(w.end)}${price != null ? ` (a partir de R$ ${price.toFixed(2)} por hora)` : ''}`;
      });
      return `${court.name} (${court.sport}): livre ${parts.join('; ')}.`;
    });
    return `Horários livres em ${date}:\n${lines.join('\n')}`;
  }

  /** Valor de um período em cada quadra e se está livre (texto para a IA). */
  async priceQuote(
    slug: string,
    date: string,
    startTime: string,
    minutes: number,
    sport?: string,
  ): Promise<string> {
    const match = /^(\d{1,2})(?::|h)?(\d{2})?h?$/.exec(startTime.trim());
    const start = match
      ? Number(match[1]) * 60 + Number(match[2] ?? 0)
      : Number.NaN;
    if (!(start >= 0 && start < 1440)) {
      return 'Horário inválido: informe no formato HH:MM.';
    }
    if (!Number.isInteger(minutes) || minutes <= 0 || start + minutes > 1440) {
      return 'Duração inválida (a reserva não pode passar da meia-noite).';
    }
    const agenda = await this.dayAgenda(slug, date, sport);
    if (typeof agenda === 'string') return agenda;

    const period = { start, end: start + minutes };
    const lines = agenda.courts.map((court) => {
      const label = `${court.name} (${court.sport})`;
      const quote = quoteRange(court.rules, period);
      if (!quote) return `${label}: fechada em parte ou em todo esse período.`;
      if (minutes < court.minDuration) {
        return `${label}: a reserva mínima é de ${court.minDuration} minutos.`;
      }
      const detail = quote.parts
        .map(
          (p) =>
            `${hourLabel(p.start)} às ${hourLabel(p.end)} a ${money(p.pricePerHour)}/h`,
        )
        .join(' + ');
      const free = freeWindows({
        rules: court.rules,
        busy: court.busy,
        minDuration: court.minDuration,
        nowMinute: agenda.nowMinute,
      }).some((w) => w.start <= period.start && w.end >= period.end);
      return `${label}: total ${money(quote.total)} (${detail}); ${free ? 'livre' : 'indisponível (ocupado ou já passou)'}.`;
    });
    return `Valores em ${date}, das ${hourLabel(period.start)} às ${hourLabel(period.end)}:\n${lines.join('\n')}`;
  }
}
