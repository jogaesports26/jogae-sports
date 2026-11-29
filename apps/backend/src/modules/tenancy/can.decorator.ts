import { SetMetadata } from '@nestjs/common';
import type { Permission } from './permissions';

export const PERMISSION_KEY = 'permission';

/** Permissão exigida pela rota (a da rota vale sobre a da classe). */
export const Can = (permission: Permission) =>
  SetMetadata(PERMISSION_KEY, permission);
