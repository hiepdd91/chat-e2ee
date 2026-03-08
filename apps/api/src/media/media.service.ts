import { Injectable, BadRequestException, Inject } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { REDIS_CLIENT } from "../common/redis.provider";
import Redis from "ioredis";
import * as Minio from "minio";

const MAX_FILE_SIZE = 2 * 1024 * 1024 * 1024;
const CHUNK_SIZE = 5 * 1024 * 1024;
const MULTIPART_TTL = 24 * 60 * 60;

@Injectable()
export class MediaService {
  private minioClient: Minio.Client;
  private bucket: string;

  constructor(
    private config: ConfigService,
    @Inject(REDIS_CLIENT) private redis: Redis,
  ) {
    this.minioClient = new Minio.Client({
      endPoint: config.get("MINIO_ENDPOINT", "minio"),
      port: parseInt(config.get("MINIO_PORT", "9000"), 10),
      useSSL: false,
      accessKey: config.get("MINIO_ACCESS_KEY", "minioadmin"),
      secretKey: config.get("MINIO_SECRET_KEY", "minioadmin"),
      pathStyle: true,
    });
    this.bucket = config.get("MINIO_BUCKET", "e2ee-media");
  }

  private presignedPut(fileKey: string, expiry: number): Promise<string> {
    return new Promise((resolve, reject) => {
      this.minioClient.presignedPutObject(
        this.bucket,
        fileKey,
        expiry,
        (err, url) => {
          if (err) reject(err);
          else resolve(url);
        },
      );
    });
  }

  private presignedGet(fileKey: string, expiry: number): Promise<string> {
    return new Promise((resolve, reject) => {
      this.minioClient.presignedGetObject(
        this.bucket,
        fileKey,
        expiry,
        (err, url) => {
          if (err) reject(err);
          else resolve(url);
        },
      );
    });
  }

  private toPublicUrl(url: string): string {
    return url.replace("http://minio:9000", "http://minio:9000");
  }

  async getUploadUrl(
    userId: string,
    filename: string,
    contentType: string,
    sizeBytes: number,
  ) {
    if (sizeBytes > MAX_FILE_SIZE)
      throw new BadRequestException("FILE_TOO_LARGE");
    const fileKey = `${userId}/${Date.now()}-${filename}`;
    const uploadUrl = await this.presignedPut(fileKey, 5 * 60);
    return {
      uploadUrl, // giữ nguyên minio:9000
      fileKey,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    };
  }

  async startMultipartUpload(
    userId: string,
    filename: string,
    sizeBytes: number,
  ) {
    if (sizeBytes > MAX_FILE_SIZE)
      throw new BadRequestException("FILE_TOO_LARGE");

    const fileKey = `${userId}/${Date.now()}-${filename}`;
    const totalParts = Math.ceil(sizeBytes / CHUNK_SIZE);

    const uploadId = await this.minioClient.initiateNewMultipartUpload(
      this.bucket,
      fileKey,
      { "Content-Type": "application/octet-stream" },
    );

    await this.redis.set(
      `multipart:${uploadId}`,
      JSON.stringify({ userId, fileKey, totalParts, sizeBytes, filename }),
      "EX",
      MULTIPART_TTL,
    );

    return { uploadId, fileKey, totalParts, chunkSize: CHUNK_SIZE };
  }

  async presignParts(
    userId: string,
    uploadId: string,
    fileKey: string,
    partNumbers: number[],
  ) {
    const session = await this.redis.get(`multipart:${uploadId}`);
    if (!session) throw new BadRequestException("UPLOAD_SESSION_NOT_FOUND");

    const parsed = JSON.parse(session);
    if (parsed.userId !== userId) throw new BadRequestException("FORBIDDEN");

    const urls: Record<number, string> = {};
    await Promise.all(
      partNumbers.map(async (partNumber) => {
        // Dùng presignedUrl method cho multipart parts
        const url = await new Promise<string>((resolve, reject) => {
          (this.minioClient as any).presignedUrl(
            "PUT",
            this.bucket,
            fileKey,
            5 * 60,
            { uploadId, partNumber: String(partNumber) },
            (err: any, presignedUrl: string) => {
              if (err) reject(err);
              else resolve(presignedUrl);
            },
          );
        });
        urls[partNumber] = url;
      }),
    );

    return { urls };
  }

  async completeMultipartUpload(
    userId: string,
    uploadId: string,
    fileKey: string,
    parts: { partNumber: number; etag: string }[],
  ) {
    const session = await this.redis.get(`multipart:${uploadId}`);
    if (!session) throw new BadRequestException("UPLOAD_SESSION_NOT_FOUND");

    const parsed = JSON.parse(session);
    if (parsed.userId !== userId) throw new BadRequestException("FORBIDDEN");

    const sortedParts = parts.sort((a, b) => a.partNumber - b.partNumber);

    await new Promise<void>((resolve, reject) => {
      (this.minioClient as any).completeMultipartUpload(
        this.bucket,
        fileKey,
        uploadId,
        sortedParts.map((p) => ({ part: p.partNumber, etag: p.etag })),
        (err: any) => {
          if (err) reject(err);
          else resolve();
        },
      );
    });

    await this.redis.del(`multipart:${uploadId}`);
    return { fileKey, completed: true };
  }

  async abortMultipartUpload(
    userId: string,
    uploadId: string,
    fileKey: string,
  ) {
    const session = await this.redis.get(`multipart:${uploadId}`);
    if (!session) throw new BadRequestException("UPLOAD_SESSION_NOT_FOUND");

    const parsed = JSON.parse(session);
    if (parsed.userId !== userId) throw new BadRequestException("FORBIDDEN");

    await new Promise<void>((resolve, reject) => {
      (this.minioClient as any).abortMultipartUpload(
        this.bucket,
        fileKey,
        uploadId,
        (err: any) => {
          if (err) reject(err);
          else resolve();
        },
      );
    });

    await this.redis.del(`multipart:${uploadId}`);
    return { aborted: true };
  }

  async getDownloadUrl(fileKey: string) {
    const url = await this.presignedGet(fileKey, 60 * 60);
    return {
      url,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    };
  }

  async deleteFile(fileKey: string): Promise<void> {
    await this.minioClient.removeObject(this.bucket, fileKey);
  }
}
