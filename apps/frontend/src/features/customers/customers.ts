import { authFetch, parseApiError } from '../../shared/lib/api'

export interface Customer {
  id: string
  notes: string | null
  phone: string
  name: string
  playerId: string | null
  birthDate: string | null
  totalReservations: number
  totalSpent: number
  noShowCount: number
  lastReservationAt: string | null
  nextReservationAt: string | null
  upcomingReservations: number
  daysSinceLastReservation: number | null
}

export type CustomerFilter = 'all' | 'inactive' | 'birthdays' | 'noShows'

export interface CustomersPage {
  items: Customer[]
  total: number
  pagina: number
  porPagina: number
  totalPaginas: number
}

export interface CustomersSummary {
  total: number
  inactive: number
  birthdays: number
  noShows: number
}

export const INACTIVE_THRESHOLD_DAYS = 30
export const NO_SHOW_ALERT_THRESHOLD = 2

export function isBirthdayThisMonth(birthDate: string | null, currentMonth: number): boolean {
  if (!birthDate) return false
  return new Date(birthDate).getUTCMonth() === currentMonth
}

export interface CustomerReservation {
  id: string
  startsAt: string
  endsAt: string
  status: 'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW'
  priceSnapshot: string
  court: { id: string; name: string }
}

export async function fetchCustomers(params: {
  q?: string
  filtro?: CustomerFilter
  pagina?: number
  porPagina?: number
}): Promise<CustomersPage> {
  const search = new URLSearchParams()
  if (params.q) search.set('q', params.q)
  if (params.filtro && params.filtro !== 'all') search.set('filtro', params.filtro)
  if (params.pagina) search.set('pagina', String(params.pagina))
  if (params.porPagina) search.set('porPagina', String(params.porPagina))
  const query = search.toString()
  const response = await authFetch(`/customers${query ? `?${query}` : ''}`)
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Não foi possível carregar os clientes'))
  }
  return response.json()
}

export async function fetchCustomersSummary(): Promise<CustomersSummary> {
  const response = await authFetch('/customers/summary')
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Não foi possível carregar o resumo dos clientes'))
  }
  return response.json()
}

export async function fetchCustomerHistory(phone: string): Promise<CustomerReservation[]> {
  const response = await authFetch(`/customers/${encodeURIComponent(phone)}`)
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Não foi possível carregar o histórico do cliente'))
  }
  return response.json()
}

export interface CustomerChanges {
  name?: string
  birthDate?: string | null
  notes?: string | null
}

export type CustomerRecord = Pick<Customer, 'id' | 'name' | 'phone' | 'birthDate' | 'notes'>

export async function updateCustomer(id: string, changes: CustomerChanges): Promise<CustomerRecord> {
  const response = await authFetch(`/customers/${id}`, { method: 'PATCH', body: JSON.stringify(changes) })
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Não foi possível salvar a ficha do cliente'))
  }
  return response.json()
}

export async function downloadCustomersCsv(): Promise<void> {
  const response = await authFetch('/customers/export')
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Não foi possível exportar os clientes'))
  }

  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'clientes.csv'
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
