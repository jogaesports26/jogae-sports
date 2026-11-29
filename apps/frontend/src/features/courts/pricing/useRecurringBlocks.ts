import { useState } from 'react'
import { useSaveStatus } from '../../../shared/hooks/useSaveStatus'
import { SessionExpiredError } from '../../../shared/lib/api'
import { replaceRecurringMaintenanceBlocks } from '../courts'
import type { Court } from '../courts'
import { timeToMinutes, toBlockDraft } from './drafts'
import type { BlockDraft } from './drafts'
import type { BlockContext } from './blockContext'

/** Bloqueios que se repetem toda semana: a lista em edição, o que está salvo e o salvamento. */
export function useRecurringBlocks(court: Court, { setError, reloadCourt, onSessionExpired }: BlockContext) {
  const [blocks, setBlocks] = useState<BlockDraft[]>(court.recurringMaintenanceBlocks.map(toBlockDraft))
  const status = useSaveStatus()
  const [baseline, setBaseline] = useState(() => JSON.stringify(court.recurringMaintenanceBlocks.map(toBlockDraft)))

  function add() {
    status.reset()
    setBlocks((rows) => [...rows, { dayOfWeek: 1, startTime: '08:00', endTime: '09:00', reason: '' }])
  }

  function update(index: number, patch: Partial<BlockDraft>) {
    status.reset()
    setBlocks((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }

  function remove(index: number) {
    status.reset()
    setBlocks((rows) => rows.filter((_, i) => i !== index))
  }

  async function save() {
    setError('')

    const invalid = blocks.findIndex((block) => timeToMinutes(block.endTime) <= timeToMinutes(block.startTime))
    if (invalid !== -1) {
      setError(`Confira o bloqueio ${invalid + 1}: o fim precisa ser depois do início.`)
      return
    }

    const ok = await status.run(async () => {
      try {
        await replaceRecurringMaintenanceBlocks(
          court.id,
          blocks.map((block) => ({
            dayOfWeek: block.dayOfWeek,
            startMinute: timeToMinutes(block.startTime),
            endMinute: timeToMinutes(block.endTime),
            reason: block.reason || undefined,
          })),
        )
      } catch (err) {
        if (err instanceof SessionExpiredError) onSessionExpired()
        throw err
      }
    })
    if (ok) {
      setBaseline(JSON.stringify(blocks))
      reloadCourt()
    }
  }

  const dirty = JSON.stringify(blocks) !== baseline
  return { blocks, status, dirty, add, update, remove, save }
}
