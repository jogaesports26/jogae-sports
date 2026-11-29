import { CanActivate, Injectable, NotFoundException } from '@nestjs/common';
import { platformConfig } from '../../platform-config';

/** Sem as chaves no ambiente, a área não existe. */
@Injectable()
export class PlatformEnabledGuard implements CanActivate {
  canActivate(): boolean {
    if (!platformConfig()) throw new NotFoundException();
    return true;
  }
}
