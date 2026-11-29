import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isManager, roleLabel } from '../src/shared/lib/roles.ts'

test('proprietário e administrador gerenciam; atendente e leitura não', () => {
  assert.equal(isManager({ role: 'COURT_OWNER' }), true)
  assert.equal(isManager({ role: 'STAFF', permission: 'ADMIN' }), true)
  assert.equal(isManager({ role: 'STAFF', permission: 'MANAGE_RESERVATIONS' }), false)
  assert.equal(isManager({ role: 'STAFF', permission: 'VIEW_ONLY' }), false)
  assert.equal(isManager({ role: 'STAFF' }), false)
})

test('rótulo de cada papel no menu', () => {
  assert.equal(roleLabel({ role: 'COURT_OWNER' }), 'Gestor')
  assert.equal(roleLabel({ role: 'STAFF', permission: 'ADMIN' }), 'Administrador')
  assert.equal(roleLabel({ role: 'STAFF', permission: 'VIEW_ONLY' }), 'Funcionário')
})
