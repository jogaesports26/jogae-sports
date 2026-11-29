import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actionLabel, actorLabel, delta, lastSeen, money, weekLabel } from '../src/features/platform/format.ts'

test('variação sobre o período anterior', () => {
  assert.deepEqual(delta(120, 100), { text: '▲ 20% sobre o período anterior', tone: 'up' })
  assert.deepEqual(delta(50, 100), { text: '▼ 50% sobre o período anterior', tone: 'down' })
  assert.equal(delta(100, 100).tone, 'flat')
  assert.equal(delta(5, 0).text, 'sem período anterior para comparar')
  assert.equal(delta(0, 0).text, 'nada nos dois períodos')
})

test('última reserva em dias de calendário', () => {
  const now = new Date(2026, 10, 29, 0, 30)
  assert.equal(lastSeen(null, now), 'nunca')
  assert.equal(lastSeen(new Date(2026, 10, 29, 0, 10).toISOString(), now), 'hoje')
  assert.equal(lastSeen(new Date(2026, 10, 28, 23, 50).toISOString(), now), 'ontem')
  assert.equal(lastSeen(new Date(2026, 10, 8, 12).toISOString(), now), 'há 21 dias')
})

test('rótulos em português, com saída para o que for novo', () => {
  assert.equal(actionLabel('court.prices'), 'Preços alterados')
  assert.equal(actionLabel('algo.novo'), 'algo.novo')
  assert.equal(actorLabel('PLATFORM'), 'você, pela plataforma')
  assert.equal(actorLabel('USER'), 'usuário')
  assert.equal(weekLabel('2026-11-23'), '23/11')
  assert.match(money(1234.5), /1\.234,50/)
})
