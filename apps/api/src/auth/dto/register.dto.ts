// ── register.dto.ts ──────────────────────────────────────────
import { IsEmail, IsString, MinLength, MaxLength, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RegisterDto {
  @ApiProperty({ example: 'alice' })
  @IsString()
  @MinLength(3)
  @MaxLength(50)
  username: string;

  @ApiProperty({ example: 'alice@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'SecurePass1!' })
  @IsString()
  @MinLength(8)
  password: string;

  @ApiProperty({ example: 'Alice Nguyen', required: false })
  @IsString()
  @IsOptional()
  displayName?: string;

  // Public key sẽ được submit riêng qua /keys endpoint sau khi đăng nhập
}
