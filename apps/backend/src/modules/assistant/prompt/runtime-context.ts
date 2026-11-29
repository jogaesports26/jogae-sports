import { BOOKING_WINDOW_DAYS } from '../booking-window';

/** Data e hora de agora (fuso do servidor) para a IA converter "hoje", "amanhã", "sábado". */
export function todayContext(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const iso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const dayNames = [
    'domingo',
    'segunda-feira',
    'terça-feira',
    'quarta-feira',
    'quinta-feira',
    'sexta-feira',
    'sábado',
  ];
  // O modelo erra ao calcular datas ("segunda" virava sábado): o calendário vai pronto.
  const calendar = Array.from({ length: BOOKING_WINDOW_DAYS + 1 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const label = i === 0 ? ' (hoje)' : i === 1 ? ' (amanhã)' : '';
    return `${dayNames[d.getDay()]}${label}: ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  return `\n\nHOJE: ${dayNames[now.getDay()]}, ${iso}, agora são ${pad(now.getHours())}h${pad(now.getMinutes())}. Dá para reservar de hoje até ${BOOKING_WINDOW_DAYS} dias à frente.\nCALENDÁRIO (use somente estas datas para converter dias da semana):\n${calendar.join('\n')}`;
}

/** Fatos que mudam com a configuração do servidor. */
export function environmentContext(provider: string, model: string): string {
  const demo =
    process.env.OTP_EXPOSE_DEV_CODE === 'true'
      ? '\nNeste ambiente de demonstração não há envio de mensagem: o código de confirmação aparece na própria tela.'
      : '';
  return `\nSe perguntarem qual IA ou modelo você usa: modelo ${model}, da ${provider}.${demo}`;
}
