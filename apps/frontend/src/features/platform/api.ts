import { API_URL, parseApiError, SessionExpiredError } from '../../shared/lib/api'
import type { Situation } from './format'

// Sessão separada da das arenas e guardada só nesta aba: fechou, saiu.
const KEY = 'jogae_platform_token'

export const platformToken = () => {
  try {
    return sessionStorage.getItem(KEY)
  } catch {
    return null
  }
}
export const savePlatformToken = (token: string) => sessionStorage.setItem(KEY, token)
export const clearPlatformToken = () => {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // sem armazenamento não há sessão guardada
  }
}

export class PlatformError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'PlatformError'
    this.status = status
  }
}

async function send(path: string, init: { body?: object; token?: string | null } = {}): Promise<Response> {
  const response = await fetch(`${API_URL}/platform${path}`, {
    method: init.body ? 'POST' : 'GET',
    cache: 'no-store',
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  })
  if (response.ok) return response
  if (response.status === 404 && path.startsWith('/auth/')) {
    throw new PlatformError(404, 'A área da plataforma não está ligada neste servidor.')
  }
  throw new PlatformError(response.status, await parseApiError(response, 'Não foi possível concluir. Tente de novo.'))
}

/** Chamada com a sessão. Em 401, apaga a sessão e avisa quem chamou. */
async function authed(path: string, body?: object): Promise<Response> {
  try {
    return await send(path, { body, token: platformToken() })
  } catch (error) {
    if (error instanceof PlatformError && error.status === 401) {
      clearPlatformToken()
      throw new SessionExpiredError()
    }
    throw error
  }
}

const json = <T>(response: Response) => response.json() as Promise<T>

export const login = (username: string, password: string) =>
  send('/auth/login', { body: { username, password } }).then(json<{ challengeToken: string }>)
export const verify = (challengeToken: string, code: string) =>
  send('/auth/verify', { body: { challengeToken, code } }).then(json<{ accessToken: string }>)
export const logout = () => authed('/auth/logout', {})
export const changePassword = (currentPassword: string, newPassword: string) =>
  authed('/auth/password', { currentPassword, newPassword })

export interface Admin {
  username: string
  name: string
}
export const fetchMe = () => authed('/me').then(json<Admin>)

export interface Overview {
  totals: {
    organizations: number
    activeOrganizations: number
    courts: number
    newCourts: number
    reservations: number
    previousReservations: number
    bookedValue: number
    previousBookedValue: number
    players: number
    newPlayers: number
  }
  situations: Record<Situation, number>
  weekly: { week: string; reservations: number }[]
  funnel: { created: number; withCourt: number; withPrice: number; withReservation: number }
  top: { id: string; name: string; reservations: number; bookedValue: number }[]
}

export interface Owner {
  name: string | null
  email: string | null
}

export interface ClientRow {
  id: string
  name: string
  slug: string | null
  situation: Situation
  isDemo: boolean
  since: string
  courts: number
  reservations: number
  bookedValue: number
  lastReservationAt: string | null
  owner: Owner
}

export interface ClientList {
  items: ClientRow[]
  total: number
  pagina: number
  porPagina: number
  totalPaginas: number
  situations: Record<Situation, number>
}

export interface ClientDetail {
  id: string
  name: string
  slug: string | null
  situation: Situation
  isDemo: boolean
  since: string
  owner: Owner
  suspension: { reason: string | null; at: string } | null
  usage: {
    days: number
    reservations: number
    previousReservations: number
    bookedValue: number
    previousBookedValue: number
    lastReservationAt: string | null
  }
  units: {
    name: string | null
    slug: string | null
    courts: { name: string; sport: string; active: boolean; priced: boolean }[]
  }[]
  team: Record<string, number>
}

export interface HistoryEntry {
  action: string
  at: string
  actor: string
  reason: string | null
}

const query = (params: Record<string, string | number | boolean | undefined>) =>
  new URLSearchParams(
    Object.entries(params)
      .filter(([, value]) => value !== undefined && value !== '' && value !== false)
      .map(([key, value]) => [key, String(value)]),
  ).toString()

export const fetchOverview = (dias: number, demonstracao: boolean) =>
  authed(`/overview?${query({ dias, demonstracao })}`).then(json<Overview>)
export const fetchClients = (params: { situacao?: string; q?: string; pagina: number; demonstracao: boolean }) =>
  authed(`/organizations?${query(params)}`).then(json<ClientList>)
export const fetchClient = (id: string) =>
  authed(`/organizations/${encodeURIComponent(id)}?dias=90`).then(json<ClientDetail>)
export const fetchHistory = (id: string) =>
  authed(`/organizations/${encodeURIComponent(id)}/history`).then(json<HistoryEntry[]>)
export const setClientStatus = (id: string, verb: 'suspend' | 'activate', reason: string) =>
  authed(`/organizations/${encodeURIComponent(id)}/${verb}`, { reason })
