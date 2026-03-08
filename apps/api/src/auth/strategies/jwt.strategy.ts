import { Injectable, UnauthorizedException, Inject } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { Request } from 'express';
import { AuthService } from '../auth.service';
import { User } from '../entities/user.entity';
import { REDIS_CLIENT } from '../../common/redis.provider';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private authService: AuthService,
    @Inject(REDIS_CLIENT) private redis: Redis,  // thay InjectRedis
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get('JWT_ACCESS_SECRET'),
      passReqToCallback: true,
    });
  }

  async validate(req: Request, payload: { sub: string; username: string }): Promise<User> {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (token) {
      const blacklisted = await this.redis.get(`blacklist:access:${token}`);
      if (blacklisted) throw new UnauthorizedException('TOKEN_REVOKED');
    }
    const user = await this.authService.findById(payload.sub);
    if (!user) throw new UnauthorizedException();
    return user;
  }
}