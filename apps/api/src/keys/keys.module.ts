// ── keys.module.ts ────────────────────────────────────────────
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PassportModule } from '@nestjs/passport';
import { AuthModule } from '../auth/auth.module';
import { KeysController } from './keys.controller';
import { KeysService } from './keys.service';
import { DeviceKey } from './entities/device-key.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([DeviceKey]),
    PassportModule,
    AuthModule,
  ],
  controllers: [KeysController],
  providers: [KeysService],
  exports: [KeysService],
})
export class KeysModule {}
