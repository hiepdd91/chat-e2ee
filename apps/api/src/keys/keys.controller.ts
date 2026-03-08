import {
  Controller, Get, Post, Delete, Body,
  Param, UseGuards, Request, HttpCode, HttpStatus, Query,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import { KeysService } from './keys.service';

class RegisterKeyDto {
  @ApiProperty({ example: 'my-laptop-001' })
  @IsString() deviceId: string;

  @ApiProperty({ description: 'Base64 SPKI public key — NEVER private key' })
  @IsString() publicKeySpki: string;

  @ApiProperty({ description: 'PIN-encrypted private key blob (server cannot decrypt)' })
  @IsString() encryptedPrivateKeyBlob: string;
}

@ApiTags('keys')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('keys')
export class KeysController {
  constructor(private keysService: KeysService) {}

  // ⚠ Các route /me/* phải đứng TRƯỚC /:userId
  @Get('me/blob')
  @ApiOperation({ summary: 'Fetch encrypted private key blob' })
  getMyBlob(@Request() req, @Query('deviceId') deviceId: string) {
    return this.keysService.getMyKeyBlob(req.user.id, deviceId);
  }

  @Get('me/devices')
  @ApiOperation({ summary: 'Lấy danh sách devices có key blob' })
  getMyDevices(@Request() req) {
    return this.keysService.getMyDevices(req.user.id);
  }

  @Get(':userId')
  @ApiOperation({ summary: 'Lấy public keys của user' })
  getUserKeys(@Param('userId') userId: string) {
    return this.keysService.getUserKeys(userId);
  }

  @Post()
  @ApiOperation({ summary: 'Đăng ký public key + encrypted private blob' })
  registerKey(@Request() req, @Body() dto: RegisterKeyDto) {
    return this.keysService.registerKey(
      req.user.id, dto.deviceId,
      dto.publicKeySpki, dto.encryptedPrivateKeyBlob,
    );
  }

  @Delete(':deviceId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke key của device' })
  revokeKey(@Request() req, @Param('deviceId') deviceId: string) {
    return this.keysService.revokeKey(req.user.id, deviceId);
  }
}