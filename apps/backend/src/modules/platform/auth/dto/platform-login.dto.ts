import { IsEmail, IsString, MaxLength } from 'class-validator';

export class PlatformLoginDto {
  @IsEmail()
  @MaxLength(200)
  email: string;

  @IsString()
  @MaxLength(200)
  password: string;
}
