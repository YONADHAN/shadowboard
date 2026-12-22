import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, unlink } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { env } from '../config/env.js';
import { logger } from './logger.js';

export interface TempUpload {
  tempPath: string;
  sizeBytes: number;
  sha256: string;
  firstBytes: Buffer;
}

const SIGNATURE_BYTES_TO_KEEP = 8;

function storageRoot(): string {
  return resolve(env.STORAGE_DIR);
}

export function resolveStoragePath(relativePath: string): string {
  const root = storageRoot();
  const absolutePath = resolve(root, relativePath);
  if (!absolutePath.startsWith(root + sep)) {
    throw new Error('Storage path escapes the storage directory');
  }
  return absolutePath;
}

export function buildPolicyDocumentPath(policyId: string, versionId: string): string {
  return `policies/${policyId}/${versionId}.pdf`;
}

export async function writeUploadToTempFile(source: Readable): Promise<TempUpload> {
  const tempPath = resolveStoragePath(`tmp/${randomUUID()}.upload`);
  await mkdir(dirname(tempPath), { recursive: true });

  const hash = createHash('sha256');
  let sizeBytes = 0;
  let firstBytes = Buffer.alloc(0);

  async function* hashWhileCopying(chunks: AsyncIterable<Buffer>) {
    for await (const chunk of chunks) {
      hash.update(chunk);
      sizeBytes += chunk.length;
      if (firstBytes.length < SIGNATURE_BYTES_TO_KEEP) {
        firstBytes = Buffer.concat([firstBytes, chunk]).subarray(0, SIGNATURE_BYTES_TO_KEEP);
      }
      yield chunk;
    }
  }

  try {
    await pipeline(source, hashWhileCopying, createWriteStream(tempPath, { flags: 'wx' }));
  } catch (error) {
    await deleteFileIfExists(tempPath);
    throw error;
  }

  return { tempPath, sizeBytes, sha256: hash.digest('hex'), firstBytes };
}

export async function moveIntoStorage(tempPath: string, relativePath: string): Promise<string> {
  const destination = resolveStoragePath(relativePath);
  await mkdir(dirname(destination), { recursive: true });
  await rename(tempPath, destination);
  return destination;
}

export async function deleteFileIfExists(absolutePath: string): Promise<void> {
  try {
    await unlink(absolutePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger.warn({ err: { message: (error as Error).message } }, 'Could not delete temporary file');
    }
  }
}
