/** O que cada bloco da tela de preços precisa da página para salvar. */
export interface BlockContext {
  /** Aviso no topo da tela, usado pelas conferências antes de salvar. */
  setError: (message: string) => void
  reloadCourt: () => void
  onSessionExpired: () => void
}
