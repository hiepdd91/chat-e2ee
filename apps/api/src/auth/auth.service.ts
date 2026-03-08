import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  Logger,
  Inject,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import Redis from "ioredis"; // thêm
import * as bcrypt from "bcrypt";
import { User } from "./entities/user.entity";
import { RegisterDto } from "./dto/register.dto";
import { LoginDto } from "./dto/login.dto";
import { REDIS_CLIENT } from "../common/redis.provider";
import { Like } from "typeorm";

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private userRepo: Repository<User>,
    private jwtService: JwtService,
    private config: ConfigService,
    @Inject(REDIS_CLIENT) private redis: Redis, // thay InjectRedis
  ) {}

  async register(dto: RegisterDto) {
    const exists = await this.userRepo.findOne({
      where: [{ username: dto.username }, { email: dto.email }],
    });
    if (exists) {
      const field =
        exists.username === dto.username ? "USERNAME_TAKEN" : "EMAIL_TAKEN";
      throw new ConflictException(field);
    }
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = this.userRepo.create({
      username: dto.username,
      email: dto.email,
      passwordHash,
      displayName: dto.displayName || dto.username,
    });
    await this.userRepo.save(user);
    this.logger.log(`New user registered: ${user.username}`);
    return this.issueTokens(user);
  }

  async login(dto: LoginDto) {
    const user = await this.userRepo.findOne({ where: { email: dto.email } });
    if (!user) throw new UnauthorizedException("INVALID_CREDENTIALS");
    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) throw new UnauthorizedException("INVALID_CREDENTIALS");
    return this.issueTokens(user);
  }

  async refresh(refreshToken: string) {
    // 1. Verify chữ ký
    let payload: { sub: string; username: string };
    try {
      payload = this.jwtService.verify(refreshToken, {
        secret: this.config.get("JWT_REFRESH_SECRET"),
      });
    } catch {
      throw new UnauthorizedException("TOKEN_EXPIRED");
    }

    // 2. Kiểm tra blacklist
    const blacklisted = await this.redis.get(
      `blacklist:refresh:${refreshToken}`,
    );
    if (blacklisted) throw new UnauthorizedException("TOKEN_REVOKED");

    // 3. Cấp access token mới
    const accessToken = this.jwtService.sign(
      { sub: payload.sub, username: payload.username },
      {
        secret: this.config.get("JWT_ACCESS_SECRET"),
        expiresIn: this.config.get("JWT_ACCESS_EXPIRES", "15m"),
      },
    );
    return { accessToken };
  }

  async logout(accessToken: string, refreshToken?: string) {
    // Blacklist access token (TTL = thời gian còn lại của token)
    try {
      const decoded = this.jwtService.decode(accessToken) as { exp: number };
      const ttl = decoded.exp - Math.floor(Date.now() / 1000);
      if (ttl > 0) {
        await this.redis.set(`blacklist:access:${accessToken}`, "1", "EX", ttl);
      }
    } catch {}

    // Blacklist refresh token (TTL = 7 ngày)
    if (refreshToken) {
      await this.redis.set(
        `blacklist:refresh:${refreshToken}`,
        "1",
        "EX",
        7 * 24 * 60 * 60,
      );
    }
  }

  async findById(id: string): Promise<User | null> {
    return this.userRepo.findOne({ where: { id } });
  }

  async searchUsers(query: string): Promise<Partial<User>[]> {
  if (!query || query.length < 2) return [];
  const users = await this.userRepo
    .createQueryBuilder('u')
    .where('LOWER(u.username) LIKE :q OR LOWER(u.display_name) LIKE :q', {
      q: `%${query.toLowerCase()}%`,
    })
    .select(['u.id', 'u.username', 'u.displayName'])
    .take(10)
    .getMany();
  return users;
}

  private issueTokens(user: User) {
    const payload = { sub: user.id, username: user.username };
    const accessToken = this.jwtService.sign(payload, {
      secret: this.config.get("JWT_ACCESS_SECRET"),
      expiresIn: this.config.get("JWT_ACCESS_EXPIRES", "15m"),
    });
    const refreshToken = this.jwtService.sign(payload, {
      secret: this.config.get("JWT_REFRESH_SECRET"),
      expiresIn: this.config.get("JWT_REFRESH_EXPIRES", "7d"),
    });
    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
      },
    };
  }
}
