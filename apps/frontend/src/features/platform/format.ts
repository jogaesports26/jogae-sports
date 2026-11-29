// Sem import com valor: este arquivo é testado direto pelo Node (edge/platform.test.ts).
export type Situation = 'ACTIVE' | 'STALLED' | 'INCOMPLETE' | 'SUSPENDED'

export const SITUATIONS: Situation[] = ['ACTIVE', 'STALLED', 'INCOMPLETE', 'SUSPENDED']

export const SITUATION_LABEL: Record<Situation, string> = {
  ACTIVE: 'Ativa',
  STALLED: 'Parada',
  INCOMPLETE: 'Incompleta',
  SUSPENDED: 'Suspensa',
}

/** Classe da pílula (primitives.css). A situação vem sempre escrita: a cor só reforça. */
export const SITUATION_PILL: Record<Situation, string> = {
  ACTIVE: 'pill--positive',
  STALLED: 'pill--warning',
  INCOMPLETE: 'pill--info',
  SUSPENDED: 'pill--negative',
}

export const SITUATION_HINT: Record<Exclude<Situation, 'ACTIVE'>, string> = {
  STALLED: 'sem reserva há 14 dias e nada marcado',
  INCOMPLETE: 'sem quadra, preço ou primeira reserva',
  SUSPENDED: 'lojinha sem receber reservas',
}

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

export const money = (value: number) =>
  value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export interface Delta {
  text: string
  tone: 'up' | 'down' | 'flat'
}

/** Variação sobre o período anterior do mesmo tamanho, sempre em palavras e sinal. */
export function delta(current: number, previous: number): Delta {
  if (previous === 0) {
    return { text: current === 0 ? 'nada nos dois períodos' : 'sem período anterior para comparar', tone: 'flat' }
  }
  const percent = Math.round(((current - previous) / previous) * 100)
  if (percent === 0) return { text: 'igual ao período anterior', tone: 'flat' }
  return percent > 0
    ? { text: `▲ ${percent}% sobre o período anterior`, tone: 'up' }
    : { text: `▼ ${Math.abs(percent)}% sobre o período anterior`, tone: 'down' }
}

const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()

export function lastSeen(iso: string | null, now = new Date()): string {
  if (!iso) return 'nunca'
  const days = Math.round((midnight(now) - midnight(new Date(iso))) / 86_400_000)
  if (days <= 0) return 'hoje'
  return days === 1 ? 'ontem' : `há ${days} dias`
}

export const monthYear = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '')

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** '2026-11-23' -> '23/11', sem passar por fuso. */
export const weekLabel = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`

const ACTIONS: Record<string, string> = {
  'organization.suspend': 'Cliente suspenso',
  'organization.activate': 'Cliente reativado',
  'profile.update': 'Perfil da arena alterado',
  'theme.restore': 'Aparência da lojinha restaurada',
  'court.create': 'Quadra criada',
  'court.update': 'Quadra alterada',
  'court.deactivate': 'Quadra desativada',
  'court.prices': 'Preços alterados',
  'court.recurring-blocks': 'Bloqueios semanais alterados',
  'coupon.create': 'Cupom criado',
  'coupon.update': 'Cupom alterado',
  'coupon.delete': 'Cupom removido',
  'staff.create': 'Pessoa adicionada à equipe',
  'staff.update': 'Acesso da equipe alterado',
  'staff.deactivate': 'Pessoa desativada',
  'customer.update': 'Ficha de cliente alterada',
  'customers.export': 'Clientes exportados',
}

export const actionLabel = (action: string) => ACTIONS[action] ?? action

const ACTORS: Record<string, string> = {
  PLATFORM: 'você, pela plataforma',
  SYSTEM: 'comando no servidor',
  OWNER: 'proprietário',
  ADMIN: 'administrador',
  ATTENDANT: 'atendente',
  VIEWER: 'somente visualiza',
}

export const actorLabel = (actor: string) => ACTORS[actor] ?? 'usuário'

export const ROLE_COUNT: [role: string, one: string, many: string][] = [
  ['OWNER', 'proprietário', 'proprietários'],
  ['ADMIN', 'administrador', 'administradores'],
  ['ATTENDANT', 'atendente', 'atendentes'],
  ['VIEWER', 'somente visualiza', 'somente visualizam'],
]
