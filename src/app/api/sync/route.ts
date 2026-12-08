import { NextResponse } from 'next/server';
import { isSessionAuthenticated } from '@/lib/auth';
import { readRemoteState, writeRemoteState } from '@/lib/storage-server';
import { createEmptyStore, isSyncPayload, mergeStores } from '@/lib/sync-merge';

export const dynamic = 'force-dynamic';

const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 Mo

export async function GET() {
  if (!(await isSessionAuthenticated())) {
    return NextResponse.json({ error: 'Non autorisé.' }, { status: 401 });
  }

  try {
    const remote = await readRemoteState();
    return NextResponse.json(
      {
        syncEnabled: remote.syncEnabled,
        storageBackend: remote.backend,
        state: remote.state,
        syncedAt: Date.now(),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('GET /api/sync failed:', err);
    return NextResponse.json(
      { error: 'Erreur lors de la lecture de la synchronisation.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  if (!(await isSessionAuthenticated())) {
    return NextResponse.json({ error: 'Non autorisé.' }, { status: 401 });
  }

  const rawText = await request.text();
  if (Buffer.byteLength(rawText, 'utf8') > MAX_PAYLOAD_BYTES) {
    return NextResponse.json({ error: 'Sauvegarde trop volumineuse.' }, { status: 413 });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 });
  }

  const clientState =
    parsedBody && typeof parsedBody === 'object' && 'state' in parsedBody
      ? (parsedBody as { state: unknown }).state
      : parsedBody;

  if (!isSyncPayload(clientState)) {
    return NextResponse.json({ error: 'Format de synchronisation invalide.' }, { status: 400 });
  }

  try {
    const remote = await readRemoteState();
    if (!remote.syncEnabled) {
      return NextResponse.json(
        {
          syncEnabled: false,
          storageBackend: remote.backend,
          state: clientState,
          syncedAt: Date.now(),
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const remoteState = remote.state ?? createEmptyStore(0);
    const merged = mergeStores(clientState, remoteState);
    merged.updatedAt = Math.max(merged.updatedAt, Date.now());
    await writeRemoteState(merged);

    return NextResponse.json(
      {
        syncEnabled: true,
        storageBackend: remote.backend,
        state: merged,
        syncedAt: Date.now(),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('POST /api/sync failed:', err);
    return NextResponse.json(
      { error: 'Erreur lors de la sauvegarde distante.' },
      { status: 500 }
    );
  }
}
