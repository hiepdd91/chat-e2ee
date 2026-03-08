import {
  Controller, Post, Get, Delete,
  Body, Param, UseGuards, Request,
  HttpCode, HttpStatus,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiProperty } from '@nestjs/swagger';
import { IsString, IsNumber, IsArray, IsIn, Max, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { MediaService } from './media.service';

const ALLOWED_TYPES = [
  'image/jpeg', 'image/png', 'image/gif', 'image/webp',
  'video/mp4', 'audio/mpeg', 'audio/ogg',
  'application/pdf', 'application/octet-stream',
];

class GetUploadUrlDto {
  @ApiProperty() @IsString() filename: string;
  @ApiProperty() @IsString() @IsIn(ALLOWED_TYPES) contentType: string;
  @ApiProperty() @IsNumber() @Max(2 * 1024 * 1024 * 1024) sizeBytes: number;
}

class StartMultipartDto {
  @ApiProperty() @IsString() filename: string;
  @ApiProperty() @IsNumber() @Max(2 * 1024 * 1024 * 1024) sizeBytes: number;
}

class PresignPartsDto {
  @ApiProperty() @IsString() uploadId: string;
  @ApiProperty() @IsString() fileKey: string;
  @ApiProperty() @IsArray() @IsNumber({}, { each: true }) partNumbers: number[];
}

class PartDto {
  @IsNumber() partNumber: number;
  @IsString() etag: string;
}

class CompleteMultipartDto {
  @ApiProperty() @IsString() uploadId: string;
  @ApiProperty() @IsString() fileKey: string;
  @ApiProperty({ type: [PartDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PartDto)
  parts: PartDto[];
}

class AbortMultipartDto {
  @ApiProperty() @IsString() uploadId: string;
  @ApiProperty() @IsString() fileKey: string;
}

@ApiTags('media')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('media')
export class MediaController {
  constructor(private mediaService: MediaService) {}

  @Post('upload-url')
  @ApiOperation({ summary: 'Pre-signed URL cho file nhỏ' })
  getUploadUrl(@Request() req, @Body() dto: GetUploadUrlDto) {
    return this.mediaService.getUploadUrl(req.user.id, dto.filename, dto.contentType, dto.sizeBytes);
  }

  @Post('multipart/start')
  @ApiOperation({ summary: 'Bắt đầu multipart upload' })
  startMultipart(@Request() req, @Body() dto: StartMultipartDto) {
    return this.mediaService.startMultipartUpload(req.user.id, dto.filename, dto.sizeBytes);
  }

  @Post('multipart/presign')
  @ApiOperation({ summary: 'Lấy presigned URLs cho các parts' })
  presignParts(@Request() req, @Body() dto: PresignPartsDto) {
    return this.mediaService.presignParts(req.user.id, dto.uploadId, dto.fileKey, dto.partNumbers);
  }

  @Post('multipart/complete')
  @ApiOperation({ summary: 'Hoàn thành multipart upload' })
  completeMultipart(@Request() req, @Body() dto: CompleteMultipartDto) {
    return this.mediaService.completeMultipartUpload(
      req.user.id, dto.uploadId, dto.fileKey, dto.parts,
    );
  }

  @Post('multipart/abort')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Hủy multipart upload' })
  abortMultipart(@Request() req, @Body() dto: AbortMultipartDto) {
    return this.mediaService.abortMultipartUpload(req.user.id, dto.uploadId, dto.fileKey);
  }

  @Get('download-url/:fileKey(*)')
  @ApiOperation({ summary: 'Pre-signed URL để download' })
  getDownloadUrl(@Param('fileKey') fileKey: string) {
    return this.mediaService.getDownloadUrl(fileKey);
  }

  @Delete(':fileKey(*)')
  @ApiOperation({ summary: 'Xóa file' })
  deleteFile(@Request() req, @Param('fileKey') fileKey: string) {
    if (!fileKey.startsWith(req.user.id)) return { error: 'FORBIDDEN' };
    return this.mediaService.deleteFile(fileKey);
  }
}