import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { SITUATIONS, type Situation } from '../domain/situation';

export const PERIODS = [30, 90, 365];

export class PlatformPeriodDto {
  @Type(() => Number)
  @IsIn(PERIODS)
  dias: number = 30;

  /** `true` inclui as contas de demonstração. */
  @IsOptional()
  @IsIn(['true', 'false'])
  demonstracao?: 'true' | 'false';

  get includeDemo() {
    return this.demonstracao === 'true';
  }
}

export class ListOrganizationsDto extends PlatformPeriodDto {
  @IsOptional()
  @IsIn(SITUATIONS)
  situacao?: Situation;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  pagina: number = 1;
}
