import { SetMetadata } from '@nestjs/common';

export const AUDIT_KEY = 'audit';

export interface AuditOptions {
  action: string;
  /** Campos do corpo cujo valor é guardado. Nunca incluir senha, token, texto livre ou foto. */
  values?: string[];
  /** Guarda só o nome dos campos enviados (dados pessoais e conteúdo grande). */
  fieldNames?: boolean;
}

/** Marca a rota para entrar no registro de auditoria quando terminar com sucesso. */
export const Audit = (
  action: string,
  options: Omit<AuditOptions, 'action'> = {},
) => SetMetadata(AUDIT_KEY, { action, ...options } satisfies AuditOptions);
