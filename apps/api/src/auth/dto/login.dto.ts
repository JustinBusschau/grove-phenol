import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'clinician@phenol.local' })
  @IsEmail()
  email!: string;

  @ApiProperty({ description: 'Password for the seeded local account' })
  @IsString()
  @IsNotEmpty()
  password!: string;
}
