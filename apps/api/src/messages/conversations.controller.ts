import {
  Controller, Get, Post, Body,
  UseGuards, Request, HttpCode, HttpStatus,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiProperty } from '@nestjs/swagger';
import { IsString, IsArray, IsEnum, IsOptional } from 'class-validator';
import { ConversationsService } from './conversations.service';
import { ConversationType } from './entities/conversation.entity';

class CreateConversationDto {
  @ApiProperty({ enum: ConversationType, example: 'direct' })
  @IsEnum(ConversationType)
  type: ConversationType;

  @ApiProperty({ example: ['user-uuid-bob'] })
  @IsArray()
  @IsString({ each: true })
  memberIds: string[];

  @ApiProperty({ example: 'Team Alpha', required: false })
  @IsString()
  @IsOptional()
  name?: string;
}

@ApiTags('conversations')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('conversations')
export class ConversationsController {
  constructor(private conversationsService: ConversationsService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách conversations của user hiện tại' })
  list(@Request() req) {
    return this.conversationsService.listForUser(req.user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Tạo conversation mới (direct hoặc group)' })
  create(@Request() req, @Body() dto: CreateConversationDto) {
    return this.conversationsService.create(
      req.user.id,
      dto.type,
      dto.memberIds,
      dto.name,
    );
  }
}