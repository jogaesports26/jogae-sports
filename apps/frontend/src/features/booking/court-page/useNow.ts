import { useEffect, useState } from 'react'

/** "Agora" da tela: atualiza a cada minuto para sumirem os horários que já começaram, sem recarregar a página. */
export function useNow() {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])

  return { now, refreshNow: () => setNow(new Date()) }
}
