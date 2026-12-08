import fs from 'node:fs/promises';
import path from 'node:path';
import { Redis } from '@upstash/redis';
import type { SyncPayload } from '@/types/anki';
import { createEmptyStore, isSyncPayload } from './sync-merge';

export type StorageBackend = 'upstash' | 'local-file' | 'local-only';

const REDIS_KEY = 'anki_perso:state:v1';
const LOCAL_DB_PATH = path.resolve(process.cwd(), '.anki-local-db.json');

function getRedisCredentials(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim();
  if (url && token) {
    return { url, token };
  }
  return null;
}

export function getStorageBackend(): StorageBackend {
  if (getRedisCredentials()) {
    return 'upstash';
  }
  if (process.env.ANKI_LOCAL_DB === '1') {
    return 'local-file';
  }
  return 'local-only';
}

function getRedisClient(): Redis | null {
  const creds = getRedisCredentials();
  if (!creds) return null;
  return new Redis({ url: creds.url, token: creds.token });
}

export async function readRemoteState(): Promise<{
  syncEnabled: boolean;
  backend: StorageBackend;
  state: SyncPayload | null;
}> {
  const backend = getStorageBackend();

  if (backend === 'upstash') {
    const redis = getRedisClient();
    if (!redis) {
      return { syncEnabled: false, backend: 'local-only', state: null };
    }
    const raw = await redis.get<unknown>(REDIS_KEY);
    if (!raw) {
      return { syncEnabled: true, backend, state: createEmptyStore(0) };
    }
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return {
      syncEnabled: true,
      backend,
      state: isSyncPayload(parsed) ? parsed : createEmptyStore(0),
    };
  }

  if (backend === 'local-file') {
    try {
      const content = await fs.readFile(LOCAL_DB_PATH, 'utf8');
      const parsed = JSON.parse(content);
      return {
        syncEnabled: true,
        backend,
        state: isSyncPayload(parsed) ? parsed : createEmptyStore(0),
      };
    } catch {
      return { syncEnabled: true, backend, state: createEmptyStore(0) };
    }
  }

  return { syncEnabled: false, backend: 'local-only', state: null };
}

export async function writeRemoteState(state: SyncPayload): Promise<{
  syncEnabled: boolean;
  backend: StorageBackend;
}> {
  const backend = getStorageBackend();

  if (backend === 'upstash') {
    const redis = getRedisClient();
    if (!redis) {
      return { syncEnabled: false, backend: 'local-only' };
    }
    await redis.set(REDIS_KEY, state);
    return { syncEnabled: true, backend };
  }

  if (backend === 'local-file') {
    await fs.writeFile(LOCAL_DB_PATH, JSON.stringify(state), 'utf8');
    return { syncEnabled: true, backend };
  }

  return { syncEnabled: false, backend: 'local-only' };
}
