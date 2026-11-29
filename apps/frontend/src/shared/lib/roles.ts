// Sem import com valor: este arquivo é testado direto pelo Node (edge/roles.test.ts).
interface SessionUser {
  role: string
  permission?: string
}

/** Proprietário e administrador: configuram a arena, veem clientes e financeiro. O servidor é quem garante. */
export function isManager(user: SessionUser): boolean {
  return user.role !== 'STAFF' || user.permission === 'ADMIN'
}

export function roleLabel(user: SessionUser): string {
  if (user.role !== 'STAFF') return 'Gestor'
  return user.permission === 'ADMIN' ? 'Administrador' : 'Funcionário'
}
