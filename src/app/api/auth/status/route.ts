import { NextResponse } from 'next/server';
import { isPinEnabled, isSessionAuthenticated } from '@/lib/auth';
import { getStorageBackend } from '@/lib/storage-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const requiresPin = isPinEnabled();
  const authenticated = await isSessionAuthenticated();
  const storageBackend = getStorageBackend();

  return NextResponse.json(
    {
      requiresPin,
      authenticated,
      cloudSyncAvailable: storageBackend !== 'local-only',
      storageBackend,
    },
    {
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}
