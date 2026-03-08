import {
  Controller, Post, Body, HttpCode, Get, Query, UseGuards,
  HttpStatus, Headers,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBody } from '@nestjs/swagger';  // thêm ApiBody
import { Throttle } from '@nestjs/throttler';
import { IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';  // thêm
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { AuthGuard } from '@nestjs/passport';

class RefreshDto {
  @ApiProperty({ example: 'eyJhbGc...' })  // thêm
  @IsString() refreshToken: string;
}

class LogoutDto {
  @ApiProperty({ example: 'eyJhbGc...' })  // thêm
  @IsString() refreshToken: string;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('register')
  @Throttle({ medium: { limit: 3, ttl: 3600000 } })
  @ApiOperation({ summary: 'Đăng ký tài khoản mới' })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ medium: { limit: 5, ttl: 900000 } })
  @ApiOperation({ summary: 'Đăng nhập' })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ medium: { limit: 10, ttl: 3600000 } })
  @ApiOperation({ summary: 'Lấy access token mới từ refresh token' })
  @ApiBody({ type: RefreshDto })  // thêm
  refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Đăng xuất — blacklist cả 2 tokens' })
  @ApiBody({ type: LogoutDto })  // thêm
  logout(
    @Headers('authorization') authHeader: string,
    @Body() dto: LogoutDto,
  ) {
    const accessToken = authHeader?.replace('Bearer ', '') ?? '';
    return this.authService.logout(accessToken, dto.refreshToken);
  }

  @Get('users/search')
  @UseGuards(AuthGuard('jwt'))
  @ApiOperation({ summary: 'Tìm user theo username' })
  searchUsers(@Query('q') q: string) {
    return this.authService.searchUsers(q);
  }
}