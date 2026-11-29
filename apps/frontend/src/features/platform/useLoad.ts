import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { SessionExpiredError } from '../../shared/lib/api'

/** Manda para a entrada quando a sessão acaba; devolve o texto dos demais erros. */
export function usePlatformError() {
  const navigate = useNavigate()
  return useCallback(
    (error: unknown): string => {
      if (error instanceof SessionExpiredError) {
        navigate('/plataforma', { replace: true, state: { notice: 'Sua sessão terminou. Entre de novo.' } })
        return ''
      }
      return error instanceof Error ? error.message : 'Não foi possível carregar.'
    },
    [navigate],
  )
}

/**
 * Carrega e recarrega quando `key` muda. Resposta atrasada de um pedido antigo é descartada.
 * Enquanto recarrega, os dados anteriores continuam na tela.
 */
export function useLoad<T>(key: string, fetcher: () => Promise<T>) {
  const toMessage = usePlatformError()
  const [state, setState] = useState<{ data: T | null; error: string; key: string }>({ data: null, error: '', key: '' })
  const [round, setRound] = useState(0)
  const latest = useRef(fetcher)

  useEffect(() => {
    latest.current = fetcher
  })

  useEffect(() => {
    let alive = true
    latest
      .current()
      .then((data) => alive && setState({ data, error: '', key }))
      .catch((error: unknown) => alive && setState((s) => ({ data: s.data, error: toMessage(error), key })))
    return () => {
      alive = false
    }
  }, [key, round, toMessage])

  const reload = useCallback(() => setRound((value) => value + 1), [])
  return { data: state.data, error: state.error, stale: state.key !== key, reload }
}
