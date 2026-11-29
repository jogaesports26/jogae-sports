import { IsISO8601 } from 'class-validator';
import type { PeriodInput } from '../../domain/inputs';

export class RescheduleReservationDto implements PeriodInput {
  @IsISO8601()
  startsAt: string;

  @IsISO8601()
  endsAt: string;
}
