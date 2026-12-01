import {
  BadRequestException,
  Controller,
  Global,
  Injectable,
  Module,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '../common/throttle.js';
import { put } from '@vercel/blob';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { config } from '../config.js';

interface UploadedImage {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

const ALLOWED: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_BYTES = 4 * 1024 * 1024;

/** Check the file's magic bytes, not just the client-supplied mimetype. */
function sniff(buf: Buffer): string | null {
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}

/**
 * Vercel Blob when BLOB_READ_WRITE_TOKEN is set (production: serverless functions
 * have no persistent disk); local disk otherwise (development).
 */
@Injectable()
export class StorageService {
  readonly root = resolve(config.uploadDir);

  async saveImage(file: UploadedImage | undefined): Promise<string> {
    if (!file) throw new BadRequestException('No file uploaded');
    if (file.size > MAX_BYTES) throw new BadRequestException('Image must be 4 MB or smaller');
    const type = sniff(file.buffer);
    if (!type || !ALLOWED[type]) throw new BadRequestException('Use a JPG, PNG or WebP image');
    const name = `${randomUUID()}.${ALLOWED[type]}`;

    if (config.blobToken) {
      // Profile photos are meant to be public; the random name makes URLs unguessable.
      const blob = await put(`images/${name}`, file.buffer, {
        access: 'public',
        contentType: type,
        token: config.blobToken,
        cacheControlMaxAge: 60 * 60 * 24 * 365,
      });
      return blob.url;
    }

    await mkdir(this.root, { recursive: true });
    await writeFile(join(this.root, name), file.buffer);
    return `/api/uploads/${name}`;
  }
}

@Controller('uploads')
export class UploadsController {
  constructor(private readonly storage: StorageService) {}

  @Post('image')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_BYTES } }))
  async upload(@UploadedFile() file: UploadedImage) {
    return { url: await this.storage.saveImage(file) };
  }
}

@Global()
@Module({ controllers: [UploadsController], providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
