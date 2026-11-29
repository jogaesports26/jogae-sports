import { IsString, Matches, MaxLength } from 'class-validator';

export class PlatformVerifyDto {
  @IsString()
  @MaxLength(1000)
  challengeToken: string;

  @Matches(/^\d{6}$/, { message: 'O código tem 6 números' })
  code: string;
}
