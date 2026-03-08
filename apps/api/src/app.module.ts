import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { BullModule } from '@nestjs/bull';

import { AuthModule } from './auth/auth.module';
import { MessagesModule } from './messages/messages.module';
import { KeysModule } from './keys/keys.module';
import { MediaModule } from './media/media.module'; 

@Module({
  imports: [
    // ── Config (.env + environment variables)
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    // ── PostgreSQL via TypeORM
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get('DB_HOST', 'localhost'),
        port: config.get<number>('DB_PORT', 5432),
        database: config.get('DB_NAME', 'e2ee_chat'),
        username: config.get('DB_USER', 'postgres'),
        password: config.get('DB_PASS', 'postgres'),
        autoLoadEntities: true,
        synchronize: config.get('NODE_ENV') !== 'production', // migration only in prod
        logging: config.get('NODE_ENV') === 'development',
      }),
    }),

    // ── Rate limiting (global)
    ThrottlerModule.forRoot([
      { name: 'short',  ttl: 1000,  limit: 10  },   // 10 req/s
      { name: 'medium', ttl: 60000, limit: 200 },    // 200 req/min
    ]),

    // ── Bull Queue (backed by Redis)
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        redis: {
          host: config.get('REDIS_HOST', 'localhost'),
          port: config.get<number>('REDIS_PORT', 6379),
        },
      }),
    }),

    // ── Feature modules
    AuthModule,
    MessagesModule,
    KeysModule,
    MediaModule,
  ],
})
export class AppModule {}
