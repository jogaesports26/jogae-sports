import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Campo ausente não muda; `null` limpa (o nome não pode ser limpo). */
export class UpdateCustomerDto {
  @ValidateIf((_dto, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ValidateIf((_dto, value) => value !== undefined && value !== null)
  @IsDateString()
  birthDate?: string | null;

  @ValidateIf((_dto, value) => value !== undefined && value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}
