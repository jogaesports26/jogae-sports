import { IsEmail, IsString, MinLength } from 'class-validator';
import { IsStrongPassword } from '../../../../shared/security/strong-password';

export class RegisterDto {
  @IsString()
  @MinLength(2)
  name: string;

  @IsEmail()
  email: string;

  @IsString()
  @IsStrongPassword()
  password: string;
}
