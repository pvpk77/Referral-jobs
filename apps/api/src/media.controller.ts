import { Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool } from 'pg';
import sharp from 'sharp';
import { z } from 'zod';
import { DomainError, recordUpload, submitVerification, verificationGaps } from '@rj/core';
import { PG_POOL } from './db.module';
import { Public, Roles, type AuthedRequest } from './auth.guard';
import { rate } from './ratelimit';

/** Pictures live on disk (a mounted volume in production). Move to object storage later by swapping these two helpers. */
const DIR = () => process.env.UPLOAD_DIR ?? join(process.cwd(), 'uploads');
const SIZES = { avatar: 480, campaign: 1280, proof: 1600 } as const;
const uploadSchema = z.object({
  kind: z.enum(['avatar', 'campaign', 'proof']),
  /** A data URL from the browser: data:image/png;base64,.... */
  data: z.string().max(8_000_000).regex(/^data:image\/(png|jpe?g|webp|heic|heif|gif);base64,/),
});
const KEY = /^[a-z0-9]{24}\.webp$/;

@Controller()
export class MediaController {
  constructor(@Inject(PG_POOL) private pool: Pool) {}

  /** Takes any common photo, strips location and camera data, resizes it and stores it as WebP. */
  @Roles('creator', 'brand', 'admin') @Post('me/uploads') @HttpCode(201)
  async upload(@Req() req: AuthedRequest, @Body() body: unknown) {
    const key0 = `up:${req.user!.id}`;
    rate.check(key0, 30, 60 * 60_000); rate.record(key0, 60 * 60_000);
    const { kind, data } = uploadSchema.parse(body);
    const raw = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
    let out: Buffer;
    try {
      const img = sharp(raw, { limitInputPixels: 40_000_000 }).rotate();
      const size = SIZES[kind];
      out = await (kind === 'avatar' ? img.resize(size, size, { fit: 'cover', position: 'attention' }) : img.resize(size, size, { fit: 'inside', withoutEnlargement: true }))
        .webp({ quality: 82 }).toBuffer();
    } catch { throw new DomainError('bad_image', 'That file is not a picture we can read. Try a JPG or PNG.'); }
    const key = `${randomBytes(12).toString('hex')}.webp`;
    await mkdir(DIR(), { recursive: true });
    await writeFile(join(DIR(), key), out);
    await recordUpload(this.pool, req.user!, kind, key, out.length);
    return { key, url: `/api/media/${key}` };
  }

  /** Keys are random, so pictures can be served without signing in, cached for a year.
   *  `?lq=1` gives a tiny blurred preview (about 1 KB) that shows while the full picture loads. */
  @Public() @Get('media/:key')
  async media(@Param('key') key: string, @Query('lq') lq: string | undefined, @Res() reply: FastifyReply) {
    if (!KEY.test(key)) throw new NotFoundException();
    try {
      let buf: Buffer;
      if (lq) {
        const small = join(DIR(), `lq-${key}`);
        buf = await readFile(small).catch(async () => {
          const made = await sharp(await readFile(join(DIR(), key))).resize(24, 24, { fit: 'inside' }).webp({ quality: 40 }).toBuffer();
          await writeFile(small, made).catch(() => {});
          return made;
        });
      } else buf = await readFile(join(DIR(), key));
      reply.header('content-type', 'image/webp').header('cache-control', 'public, max-age=31536000, immutable').send(buf);
    } catch { throw new NotFoundException(); }
  }

  /** What is still missing before the verification form can be sent. */
  @Roles('creator', 'brand') @Get('me/verification')
  async gaps(@Req() req: AuthedRequest) {
    return { status: req.user!.status, submittedAt: req.user!.submittedAt ?? null, reason: req.user!.reason ?? null, missing: await verificationGaps(this.pool, req.user!) };
  }

  @Roles('creator', 'brand') @Post('me/verification') @HttpCode(204)
  async submit(@Req() req: AuthedRequest) { await submitVerification(this.pool, req.user!); }
}
