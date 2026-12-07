import { openDB, type IDBPDatabase } from 'idb';
import type { DocumentOverlays, PageModel, SavedDocumentSession } from '../types/editor';

const DB_NAME = 'foliopdf_studio_db';
const DB_VERSION = 1;
const SESSIONS_STORE = 'sessions';
const SIGNATURES_STORE = 'signatures';

export interface SavedSignature {
  id: string;
  label: string;
  src: string;
  createdAt: number;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(SESSIONS_STORE)) {
          const store = db.createObjectStore(SESSIONS_STORE, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains(SIGNATURES_STORE)) {
          db.createObjectStore(SIGNATURES_STORE, { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveDocumentSession(session: SavedDocumentSession): Promise<void> {
  const db = await getDb();
  // Clone ArrayBuffers safely before persisting so detached buffers never happen
  const clonedSourceDocs: Record<string, ArrayBuffer> = {};
  for (const [key, buf] of Object.entries(session.sourceDocs)) {
    clonedSourceDocs[key] = buf.slice(0);
  }
  await db.put(SESSIONS_STORE, {
    ...session,
    sourceDocs: clonedSourceDocs,
  });
}

export async function loadDocumentSession(id: string): Promise<SavedDocumentSession | undefined> {
  const db = await getDb();
  return db.get(SESSIONS_STORE, id);
}

export async function listDocumentSessions(): Promise<
  Array<{ id: string; name: string; updatedAt: number; pageCount: number }>
> {
  const db = await getDb();
  const all = (await db.getAll(SESSIONS_STORE)) as SavedDocumentSession[];
  return all
    .map((s) => ({
      id: s.id,
      name: s.name,
      updatedAt: s.updatedAt,
      pageCount: s.pageCount,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteDocumentSession(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(SESSIONS_STORE, id);
}

export async function saveSignatureItem(sig: SavedSignature): Promise<void> {
  const db = await getDb();
  await db.put(SIGNATURES_STORE, sig);
}

export async function listSavedSignatures(): Promise<SavedSignature[]> {
  const db = await getDb();
  const items = (await db.getAll(SIGNATURES_STORE)) as SavedSignature[];
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteSavedSignature(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(SIGNATURES_STORE, id);
}

export function createDefaultOverlays(): DocumentOverlays {
  return {
    header: {
      enabled: false,
      left: '',
      center: '',
      right: '',
      fontSize: 10,
      color: '#475569',
    },
    footer: {
      enabled: false,
      left: '',
      center: '',
      right: '',
      fontSize: 10,
      color: '#475569',
    },
    pageNumbers: {
      enabled: false,
      position: 'bottom-center',
      format: 'n-of-total',
      startFrom: 1,
      fontSize: 10,
      color: '#475569',
    },
    watermark: {
      enabled: false,
      text: 'CONFIDENTIAL',
      fontSize: 54,
      color: '#94a3b8',
      opacity: 0.22,
      rotation: -35,
    },
  };
}

export function clonePages(pages: PageModel[]): PageModel[] {
  return structuredClone(pages);
}

const PREFS_KEY = 'foliopdf_workspace_prefs_v1';

export interface WorkspacePrefs {
  theme: 'light' | 'dark';
  lastSessionId: string | null;
}

export function loadWorkspacePrefs(): WorkspacePrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { theme: 'light', lastSessionId: null };
    const parsed = JSON.parse(raw) as Partial<WorkspacePrefs>;
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      lastSessionId: typeof parsed.lastSessionId === 'string' ? parsed.lastSessionId : null,
    };
  } catch {
    return { theme: 'light', lastSessionId: null };
  }
}

export function saveWorkspacePrefs(patch: Partial<WorkspacePrefs>): void {
  try {
    const cur = loadWorkspacePrefs();
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...cur, ...patch }));
  } catch {
    // Ignore storage quota errors
  }
}
