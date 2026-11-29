import { IsString, MaxLength } from 'class-validator';

export class PlatformLoginDto {
  @IsString()
  @MaxLength(60)
  username: string;

  @IsString()
  @MaxLength(200)
  password: string;
}
