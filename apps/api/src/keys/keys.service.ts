import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { createHash } from "crypto";
import { DeviceKey } from "./entities/device-key.entity";

@Injectable()
export class KeysService {
  constructor(
    @InjectRepository(DeviceKey)
    private keyRepo: Repository<DeviceKey>,
  ) {}

  async registerKey(
    userId: string,
    deviceId: string,
    publicKeySpki: string,
    encryptedPrivateKeyBlob: string,
  ): Promise<DeviceKey> {
    if (!this.isValidBase64(publicKeySpki)) {
      throw new BadRequestException("INVALID_KEY_FORMAT");
    }

    const exists = await this.keyRepo.findOne({
      where: { userId, deviceId, isActive: true },
    });
    if (exists) throw new ConflictException("DEVICE_EXISTS");

    const spkiBytes = Buffer.from(publicKeySpki, "base64");
    const keyFingerprint = createHash("sha256").update(spkiBytes).digest("hex");

    const key = this.keyRepo.create({
      userId,
      deviceId,
      publicKeySpki,
      keyFingerprint,
      encryptedPrivateKeyBlob,
    });
    return this.keyRepo.save(key);
  }

  async getUserKeys(userId: string): Promise<DeviceKey[]> {
    return this.keyRepo.find({
      where: { userId, isActive: true },
      order: { createdAt: "DESC" },
    });
  }

  // Fetch encrypted blob của chính user (để restore sang device mới)
  async getMyKeyBlob(
    userId: string,
    deviceId: string,
  ): Promise<{
    encryptedPrivateKeyBlob: string | null;
    keyFingerprint: string;
  }> {
    const key = await this.keyRepo.findOne({
      where: { userId, deviceId, isActive: true },
    });
    if (!key) throw new NotFoundException("KEY_NOT_FOUND");
    return {
      encryptedPrivateKeyBlob: key.encryptedPrivateKeyBlob,
      keyFingerprint: key.keyFingerprint,
    };
  }

  async revokeKey(userId: string, deviceId: string): Promise<void> {
    const key = await this.keyRepo.findOne({
      where: { userId, deviceId, isActive: true },
    });
    if (!key) throw new NotFoundException("KEY_NOT_FOUND");
    key.isActive = false;
    await this.keyRepo.save(key);
  }

  async getMyDevices(userId: string) {
    const keys = await this.keyRepo.find({
      where: { userId, isActive: true },
      order: { createdAt: "DESC" },
    });
    // Filter sau khi fetch đủ fields
    return keys
      .filter((k) => k.encryptedPrivateKeyBlob)
      .map((k) => ({
        deviceId: k.deviceId,
        keyFingerprint: k.keyFingerprint,
        createdAt: k.createdAt,
      }));
  }

  private isValidBase64(str: string): boolean {
    try {
      return Buffer.from(str, "base64").toString("base64") === str;
    } catch {
      return false;
    }
  }
}
