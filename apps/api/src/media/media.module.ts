import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module';
import { MediaService } from './media.service';
import { MediaController } from './media.controller';
import { RedisProvider } from '../common/redis.provider';

@Module({
  imports: [ConfigModule, AuthModule],
  providers: [MediaService, RedisProvider],
  controllers: [MediaController],
  exports: [MediaService],
})
export class MediaModule {}