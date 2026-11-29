import { IsString, MaxLength, MinLength } from 'class-validator';
import { IsStrongPassword } from '../../../../shared/security/strong-password';

/** A conta que enxerga a plataforma inteira exige senha mais longa que as demais. */
export const PLATFORM_PASSWORD_MIN_LENGTH = 12;

export class PlatformPasswordDto {
  @IsString()
  @MaxLength(200)
  currentPassword: string;

  @IsString()
  @MinLength(PLATFORM_PASSWORD_MIN_LENGTH, {
    message: `A senha deve ter pelo menos ${PLATFORM_PASSWORD_MIN_LENGTH} caracteres`,
  })
  @IsStrongPassword()
  newPassword: string;
}
