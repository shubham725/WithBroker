import fs from 'node:fs';
import path from 'node:path';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { Pool } from 'pg';

export type InstagramStorageBackendMode = 'firestore' | 'postgres' | 'memory';

export interface StoredInstagramOAuthState {
  stateHash: string;
  nonceHash: string;
  adminEmail: string;
  adminUid: string;
  redirectUri: string;
  createdAt: number;
  expiresAt: number;
  consumedAt: number | null;
}

export interface StoredInstagramConnection {
  provider: 'meta_unified';
  connectionStatus: 'Connected' | 'Expired' | 'Revoked' | 'Error';
  encryptedAccessToken: string;
  tokenType: string;
  expiresAt: string | null;
  instagramAccountId: string;
  username: string;
  accountName: string | null;
  profilePictureUrl: string | null;
  followersCount: number | null;
  mediaCount: number | null;
  accountType: string | null;
  facebookPageId: string | null;
  facebookPageName: string | null;
  grantedPermissions: string[];
  declinedPermissions: string[];
  connectedByEmail: string;
  connectedAt: string;
  updatedAt: string;
  lastVerifiedAt: string | null;
  lastError: string | null;
}

export interface InstagramStorageAdapter {
  readonly mode: InstagramStorageBackendMode;
  saveOAuthState(state: StoredInstagramOAuthState): Promise<void>;
  consumeOAuthState(stateHash: string, nowMs: number): Promise<StoredInstagramOAuthState | null>;
  getConnection(): Promise<StoredInstagramConnection | null>;
  saveConnection(record: StoredInstagramConnection): Promise<void>;
  deleteConnection(): Promise<void>;
}

const FIRESTORE_STATES_COLLECTION = 'crm_instagram_oauth_states';
const FIRESTORE_CONNECTIONS_COLLECTION = 'crm_private_integrations';
const FIRESTORE_CONNECTION_DOC_ID = 'instagram';
const POSTGRES_CONNECTION_KEY = 'instagram';
const MAX_MEMORY_STATES = 200;

interface MemoryInstagramStore {
  states: Map<string, StoredInstagramOAuthState>;
  connection: StoredInstagramConnection | null;
}

declare global {
  var _wbInstagramMemoryStore: MemoryInstagramStore | undefined;
  var _wbInstagramPgPool: Pool | undefined;
  var _wbInstagramPgSchemaReady: Promise<void> | undefined;
}

function getMemoryStore(): MemoryInstagramStore {
  if (!globalThis._wbInstagramMemoryStore) {
    globalThis._wbInstagramMemoryStore = {
      states: new Map<string, StoredInstagramOAuthState>(),
      connection: null,
    };
  }
  return globalThis._wbInstagramMemoryStore;
}

export function createMemoryInstagramStorage(initial?: Partial<MemoryInstagramStore>): InstagramStorageAdapter {
  const store: MemoryInstagramStore = {
    states: initial?.states ?? new Map<string, StoredInstagramOAuthState>(),
    connection: initial?.connection ?? null,
  };

  return {
    mode: 'memory',
    async saveOAuthState(state) {
      // Prune expired or consumed entries when approaching bound
      if (store.states.size >= MAX_MEMORY_STATES) {
        const now = Date.now();
        for (const [key, item] of store.states.entries()) {
          if (item.consumedAt !== null || item.expiresAt <= now) {
            store.states.delete(key);
          }
        }
        while (store.states.size >= MAX_MEMORY_STATES) {
          const oldest = store.states.keys().next().value;
          if (!oldest) break;
          store.states.delete(oldest);
        }
      }
      store.states.set(state.stateHash, { ...state });
    },
    async consumeOAuthState(stateHash, nowMs) {
      const existing = store.states.get(stateHash);
      if (!existing) return null;
      if (existing.consumedAt !== null) return null;
      if (existing.expiresAt <= nowMs) {
        store.states.delete(stateHash);
        return null;
      }
      const updated: StoredInstagramOAuthState = { ...existing, consumedAt: nowMs };
      store.states.set(stateHash, updated);
      return { ...updated };
    },
    async getConnection() {
      return store.connection ? { ...store.connection } : null;
    },
    async saveConnection(record) {
      store.connection = { ...record };
    },
    async deleteConnection() {
      store.connection = null;
    },
  };
}

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseAppletConfig(): FirebaseAppletConfig | null {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', '..', 'firebase-applet-config.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8')) as FirebaseAppletConfig;
        if (parsed.projectId) return parsed;
      }
    } catch {
      // Ignore unreadable config candidate
    }
  }
  return null;
}

function parseServiceAccountFromEnv(): Record<string, unknown> | null {
  const raw =
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() ||
    process.env.RENTAL_FIREBASE_CREDENTIALS?.trim() ||
    '';
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (
      typeof parsed.project_id === 'string' &&
      typeof parsed.client_email === 'string' &&
      typeof parsed.private_key === 'string'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function getConfiguredFirestoreAdmin(): Firestore | null {
  const serviceAccount = parseServiceAccountFromEnv();
  const appletConfig = loadFirebaseAppletConfig();
  if (!serviceAccount || !appletConfig?.projectId) return null;
  if (serviceAccount.project_id !== appletConfig.projectId) return null;

  const appName = 'wb-instagram-oauth-admin';
  const existingApp = getApps().find((a) => a.name === appName);
  const app =
    existingApp ||
    initializeApp(
      {
        projectId: appletConfig.projectId,
        credential: cert(serviceAccount as Parameters<typeof cert>[0]),
      },
      appName
    );

  return appletConfig.firestoreDatabaseId
    ? getFirestore(app, appletConfig.firestoreDatabaseId)
    : getFirestore(app);
}

function createFirestoreInstagramStorage(db: Firestore): InstagramStorageAdapter {
  return {
    mode: 'firestore',
    async saveOAuthState(state) {
      await db.collection(FIRESTORE_STATES_COLLECTION).doc(state.stateHash).set(state);
    },
    async consumeOAuthState(stateHash, nowMs) {
      const ref = db.collection(FIRESTORE_STATES_COLLECTION).doc(stateHash);
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) return null;
        const data = snap.data() as StoredInstagramOAuthState | undefined;
        if (!data) return null;
        if (data.consumedAt !== null && data.consumedAt !== undefined) return null;
        if (typeof data.expiresAt !== 'number' || data.expiresAt <= nowMs) return null;
        tx.update(ref, { consumedAt: nowMs });
        return { ...data, consumedAt: nowMs };
      });
    },
    async getConnection() {
      const snap = await db
        .collection(FIRESTORE_CONNECTIONS_COLLECTION)
        .doc(FIRESTORE_CONNECTION_DOC_ID)
        .get();
      if (!snap.exists) return null;
      return (snap.data() as StoredInstagramConnection | undefined) ?? null;
    },
    async saveConnection(record) {
      await db
        .collection(FIRESTORE_CONNECTIONS_COLLECTION)
        .doc(FIRESTORE_CONNECTION_DOC_ID)
        .set(record);
    },
    async deleteConnection() {
      await db
        .collection(FIRESTORE_CONNECTIONS_COLLECTION)
        .doc(FIRESTORE_CONNECTION_DOC_ID)
        .delete();
    },
  };
}

function hasPostgresEnv(): boolean {
  if (process.env.DATABASE_URL?.trim()) return true;
  return Boolean(
    process.env.SQL_HOST?.trim() &&
      process.env.SQL_USER?.trim() &&
      process.env.SQL_PASSWORD?.trim() &&
      process.env.SQL_DB_NAME?.trim()
  );
}

function getPostgresPool(): Pool {
  if (!globalThis._wbInstagramPgPool) {
    globalThis._wbInstagramPgPool = process.env.DATABASE_URL?.trim()
      ? new Pool({
          connectionString: process.env.DATABASE_URL.trim(),
          max: 5,
          connectionTimeoutMillis: 15000,
          idleTimeoutMillis: 30000,
        })
      : new Pool({
          host: process.env.SQL_HOST,
          user: process.env.SQL_USER,
          password: process.env.SQL_PASSWORD,
          database: process.env.SQL_DB_NAME,
          max: 5,
          connectionTimeoutMillis: 15000,
          idleTimeoutMillis: 30000,
        });
  }
  return globalThis._wbInstagramPgPool;
}

async function ensurePostgresInstagramTables(pool: Pool): Promise<void> {
  if (!globalThis._wbInstagramPgSchemaReady) {
    globalThis._wbInstagramPgSchemaReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS crm_instagram_oauth_states (
          state_hash TEXT PRIMARY KEY,
          nonce_hash TEXT NOT NULL,
          admin_email TEXT NOT NULL,
          admin_uid TEXT NOT NULL,
          redirect_uri TEXT NOT NULL,
          created_at BIGINT NOT NULL,
          expires_at BIGINT NOT NULL,
          consumed_at BIGINT NULL
        );
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS crm_instagram_connections (
          id TEXT PRIMARY KEY,
          payload JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
    })();
  }
  return globalThis._wbInstagramPgSchemaReady;
}

function createPostgresInstagramStorage(pool: Pool): InstagramStorageAdapter {
  return {
    mode: 'postgres',
    async saveOAuthState(state) {
      await ensurePostgresInstagramTables(pool);
      await pool.query(
        `
        INSERT INTO crm_instagram_oauth_states (
          state_hash, nonce_hash, admin_email, admin_uid, redirect_uri, created_at, expires_at, consumed_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (state_hash) DO UPDATE SET
          nonce_hash = EXCLUDED.nonce_hash,
          admin_email = EXCLUDED.admin_email,
          admin_uid = EXCLUDED.admin_uid,
          redirect_uri = EXCLUDED.redirect_uri,
          created_at = EXCLUDED.created_at,
          expires_at = EXCLUDED.expires_at,
          consumed_at = EXCLUDED.consumed_at
        `,
        [
          state.stateHash,
          state.nonceHash,
          state.adminEmail,
          state.adminUid,
          state.redirectUri,
          state.createdAt,
          state.expiresAt,
          state.consumedAt,
        ]
      );
    },
    async consumeOAuthState(stateHash, nowMs) {
      await ensurePostgresInstagramTables(pool);
      const result = await pool.query<{
        state_hash: string;
        nonce_hash: string;
        admin_email: string;
        admin_uid: string;
        redirect_uri: string;
        created_at: string | number;
        expires_at: string | number;
        consumed_at: string | number | null;
      }>(
        `
        UPDATE crm_instagram_oauth_states
        SET consumed_at = $1
        WHERE state_hash = $2
          AND consumed_at IS NULL
          AND expires_at > $1
        RETURNING state_hash, nonce_hash, admin_email, admin_uid, redirect_uri, created_at, expires_at, consumed_at
        `,
        [nowMs, stateHash]
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        stateHash: row.state_hash,
        nonceHash: row.nonce_hash,
        adminEmail: row.admin_email,
        adminUid: row.admin_uid,
        redirectUri: row.redirect_uri,
        createdAt: Number(row.created_at),
        expiresAt: Number(row.expires_at),
        consumedAt: row.consumed_at !== null ? Number(row.consumed_at) : null,
      };
    },
    async getConnection() {
      await ensurePostgresInstagramTables(pool);
      const result = await pool.query<{ payload: StoredInstagramConnection }>(
        `SELECT payload FROM crm_instagram_connections WHERE id = $1 LIMIT 1`,
        [POSTGRES_CONNECTION_KEY]
      );
      return result.rows[0]?.payload ?? null;
    },
    async saveConnection(record) {
      await ensurePostgresInstagramTables(pool);
      await pool.query(
        `
        INSERT INTO crm_instagram_connections (id, payload, updated_at)
        VALUES ($1, $2::jsonb, NOW())
        ON CONFLICT (id) DO UPDATE SET
          payload = EXCLUDED.payload,
          updated_at = NOW()
        `,
        [POSTGRES_CONNECTION_KEY, JSON.stringify(record)]
      );
    },
    async deleteConnection() {
      await ensurePostgresInstagramTables(pool);
      await pool.query(`DELETE FROM crm_instagram_connections WHERE id = $1`, [
        POSTGRES_CONNECTION_KEY,
      ]);
    },
  };
}

/**
 * Resolves the server-side storage adapter using existing WithBroker backends:
 * 1. Existing Firebase Firestore project via Admin SDK (when service account JSON env is present)
 * 2. Existing PostgreSQL database (when SQL_* or DATABASE_URL env is present)
 * 3. Process-memory fallback for local dev/testing (never persisted unencrypted to disk)
 */
export function resolveInstagramStorageAdapter(): InstagramStorageAdapter {
  const firestoreDb = getConfiguredFirestoreAdmin();
  if (firestoreDb) {
    return createFirestoreInstagramStorage(firestoreDb);
  }
  if (hasPostgresEnv()) {
    return createPostgresInstagramStorage(getPostgresPool());
  }
  return createMemoryInstagramStorage(getMemoryStore());
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}
