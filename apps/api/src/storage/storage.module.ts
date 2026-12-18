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
  originalname?: string;
}

export interface SavedDesign {
  url: string;
  name: string;
  type: string;
  size: number;
}

const ALLOWED: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_BYTES = 4 * 1024 * 1024;

/** Check the file's magic bytes, not just the client-supplied mimetype. */
function sniff(buf: Buffer): string | null {
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buf.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
  return null;
}

/** Print files customers attach to orders (logo, design). SVG is excluded: it can carry scripts. */
const DESIGN_ALLOWED: Record<string, string> = { ...ALLOWED, 'application/pdf': 'pdf' };

/** Keeps the customer's file name readable but safe to show and to use in a download. */
export function cleanFileName(name: string | undefined, ext: string): string {
  // multer decodes the name as latin1; recover UTF-8 (Arabic file names)
  let n = name ? Buffer.from(name, 'latin1').toString('utf8') : '';
  // Control characters are intentionally removed from customer-supplied filenames.
  // eslint-disable-next-line no-control-regex
  n = n.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  return n || `logo.${ext}`;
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

  /** Logo / design file for a card order: PNG, JPG, WebP or PDF up to 4 MB. */
  async saveDesign(file: UploadedImage | undefined): Promise<SavedDesign> {
    if (!file) throw new BadRequestException('No file uploaded');
    if (file.size > MAX_BYTES) throw new BadRequestException('File must be 4 MB or smaller');
    const type = sniff(file.buffer);
    if (!type || !DESIGN_ALLOWED[type]) throw new BadRequestException('Use a PNG, JPG, WebP or PDF file');
    const ext = DESIGN_ALLOWED[type];
    const stored = `${randomUUID()}.${ext}`;
    const name = cleanFileName(file.originalname, ext);

    if (config.blobToken) {
      // Unguessable public URL, like profile photos; only the customer and admins see it.
      const blob = await put(`designs/${stored}`, file.buffer, {
        access: 'public',
        contentType: type,
        token: config.blobToken,
        cacheControlMaxAge: 60 * 60 * 24 * 365,
      });
      return { url: blob.url, name, type, size: file.size };
    }
    await mkdir(this.root, { recursive: true });
    await writeFile(join(this.root, stored), file.buffer);
    return { url: `/api/uploads/${stored}`, name, type, size: file.size };
  }
}

/** A design URL this platform stored (Vercel Blob designs/ folder or local dev uploads). */
export function isOwnDesignUrl(url: string): boolean {
  return /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/designs\/[\w.-]+$/i.test(url) || /^\/api\/uploads\/[\w-]+\.(png|jpg|webp|pdf)$/.test(url);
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

  @Post('design')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_BYTES } }))
  uploadDesign(@UploadedFile() file: UploadedImage) {
    return this.storage.saveDesign(file);
  }
}

@Global()
@Module({ controllers: [UploadsController], providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
