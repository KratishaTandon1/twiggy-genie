import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DbClient } from '../db/index.js';
import { CITY_CENTROIDS, VALID_ALLERGENS, VALID_CITIES, VALID_DIETS, type Diet } from '../config.js';
import { normalizeAllergen } from './guardrails.js';

export interface UserProfile {
  id: string;
  email: string | null;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  budget: number | null;
  is_eval: boolean;
  created_at: string;
}

interface RawUserRow {
  id: string;
  email: string | null;
  name: string;
  password_hash: string | null;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: string;
  allergens_json: string;
  budget: number | null;
  is_eval: number | boolean;
  created_at: string;
}

export function rowToUser(row: RawUserRow): UserProfile {
  let allergens: string[] = [];
  try {
    const parsed = JSON.parse(row.allergens_json || '[]');
    if (Array.isArray(parsed)) allergens = parsed.map((a) => normalizeAllergen(String(a)));
  } catch {
    allergens = [];
  }
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    city: row.city,
    address: row.address,
    lat: Number(row.lat),
    lng: Number(row.lng),
    diet: normalizeDiet(row.diet),
    allergens: Array.from(new Set(allergens)),
    budget: row.budget === null || row.budget === undefined ? null : Number(row.budget),
    is_eval: Boolean(row.is_eval),
    created_at: row.created_at,
  };
}

export function normalizeDiet(input: string | undefined | null): Diet {
  const clean = String(input ?? 'veg').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (clean === 'jain' || clean === 'jainfriendly') return 'jain';
  if (clean === 'eggetarian' || clean === 'egg' || clean === 'ova' || clean === 'eggitarian') return 'eggetarian';
  if (clean === 'nonveg' || clean === 'nonvegetarian' || clean === 'meat') return 'nonveg';
  if ((VALID_DIETS as readonly string[]).includes(clean)) return clean as Diet;
  return 'veg';
}

export function normalizeCity(input: string | undefined | null): string {
  const clean = String(input ?? 'Bengaluru').trim().toLowerCase();
  const match = VALID_CITIES.find((c) => c.toLowerCase() === clean);
  if (match) return match;
  if (clean === 'bangalore' || clean === 'blr') return 'Bengaluru';
  if (clean === 'bombay' || clean === 'bom') return 'Mumbai';
  if (clean === 'new delhi' || clean === 'ncr') return 'Delhi';
  if (clean === 'hyd') return 'Hyderabad';
  if (clean === 'madras' || clean === 'chn') return 'Chennai';
  if (clean === 'pnq' || clean === 'poona') return 'Pune';
  return 'Bengaluru';
}

export function normalizeAllergensList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out = new Set<string>();
  for (const item of input) {
    const norm = normalizeAllergen(String(item ?? ''));
    if (norm) out.add(norm);
  }
  return Array.from(out).filter((a) => (VALID_ALLERGENS as readonly string[]).includes(a) || a.length > 0);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function issueToken(db: DbClient, userId: string, label = 'session'): Promise<string> {
  const raw = `twg_${crypto.randomBytes(28).toString('base64url')}`;
  const tokenHash = hashToken(raw);
  const id = `tok_${crypto.randomBytes(8).toString('hex')}`;
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO api_tokens (id, user_id, token_hash, label, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, userId, tokenHash, label, now, null],
  );
  return raw;
}

export async function getUserByToken(db: DbClient, rawToken: string): Promise<UserProfile | null> {
  if (!rawToken || !rawToken.startsWith('twg_')) return null;
  const tokenHash = hashToken(rawToken);
  const row = await db.queryOne<RawUserRow & { token_expires_at: string | null }>(
    `SELECT u.*, t.expires_at AS token_expires_at
     FROM api_tokens t
     JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = ?`,
    [tokenHash],
  );
  if (!row) return null;
  if (row.token_expires_at && new Date(row.token_expires_at).getTime() < Date.now()) {
    return null;
  }
  return rowToUser(row);
}

export async function getUserById(db: DbClient, userId: string): Promise<UserProfile | null> {
  const row = await db.queryOne<RawUserRow>('SELECT * FROM users WHERE id = ?', [userId]);
  return row ? rowToUser(row) : null;
}

export async function createUser(
  db: DbClient,
  input: {
    email?: string | null;
    name?: string;
    password?: string;
    city?: string;
    address?: string;
    diet?: string;
    allergens?: unknown;
    budget?: number | null;
    isEval?: boolean;
  },
): Promise<{ user: UserProfile; token: string }> {
  const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
  const city = normalizeCity(input.city);
  const centroid = CITY_CENTROIDS[city] ?? CITY_CENTROIDS.Bengaluru;
  const diet = normalizeDiet(input.diet);
  const allergens = normalizeAllergensList(input.allergens);
  const address = input.address?.trim() || centroid.defaultAddress;
  const name = input.name?.trim() || (input.isEval ? `Eval User (${city})` : 'Twiggy Diner');
  const email = input.email?.trim().toLowerCase() || null;
  const passwordHash = input.password ? hashPassword(input.password) : null;
  const budget =
    input.budget === undefined || input.budget === null || Number.isNaN(Number(input.budget))
      ? null
      : Math.max(0, Number(input.budget));
  const now = new Date().toISOString();

  await db.run(
    `INSERT INTO users (id, email, name, password_hash, city, address, lat, lng, diet, allergens_json, budget, is_eval, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      email,
      name,
      passwordHash,
      city,
      address,
      centroid.lat,
      centroid.lng,
      diet,
      JSON.stringify(allergens),
      budget,
      input.isEval ? 1 : 0,
      now,
    ],
  );

  const token = await issueToken(db, id, input.isEval ? 'eval' : 'session');
  const user = (await getUserById(db, id))!;
  return { user, token };
}

export async function updateUserProfile(
  db: DbClient,
  userId: string,
  patch: {
    name?: string;
    city?: string;
    address?: string;
    diet?: string;
    allergens?: unknown;
    budget?: number | null;
  },
): Promise<UserProfile> {
  const existing = await getUserById(db, userId);
  if (!existing) throw new Error('User not found');

  const city = patch.city ? normalizeCity(patch.city) : existing.city;
  const centroid = CITY_CENTROIDS[city] ?? CITY_CENTROIDS.Bengaluru;
  const cityChanged = city !== existing.city;
  const address = patch.address?.trim() || (cityChanged ? centroid.defaultAddress : existing.address);
  const lat = cityChanged ? centroid.lat : existing.lat;
  const lng = cityChanged ? centroid.lng : existing.lng;
  const name = patch.name?.trim() || existing.name;
  const diet = patch.diet !== undefined ? normalizeDiet(patch.diet) : existing.diet;
  const allergens = patch.allergens !== undefined ? normalizeAllergensList(patch.allergens) : existing.allergens;
  const budget =
    patch.budget === undefined
      ? existing.budget
      : patch.budget === null || Number.isNaN(Number(patch.budget))
        ? null
        : Math.max(0, Number(patch.budget));

  await db.run(
    `UPDATE users SET name = ?, city = ?, address = ?, lat = ?, lng = ?, diet = ?, allergens_json = ?, budget = ?
     WHERE id = ?`,
    [name, city, address, lat, lng, diet, JSON.stringify(allergens), budget, userId],
  );

  return (await getUserById(db, userId))!;
}

export async function authenticatePassword(
  db: DbClient,
  email: string,
  password: string,
): Promise<{ user: UserProfile; token: string } | null> {
  const row = await db.queryOne<RawUserRow>('SELECT * FROM users WHERE email = ?', [
    email.trim().toLowerCase(),
  ]);
  if (!row || !verifyPassword(password, row.password_hash)) return null;
  const token = await issueToken(db, row.id, 'login');
  return { user: rowToUser(row), token };
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const queryToken = req.query.token;
  if (typeof queryToken === 'string' && queryToken.startsWith('twg_')) {
    return queryToken;
  }
  return null;
}

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  rawToken?: string;
}

export function requireAuth(db: DbClient) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({
          error: 'UNAUTHORIZED',
          message: 'Missing Bearer token. Provide Authorization: Bearer <token> or obtain one from POST /api/eval/token.',
        });
        return;
      }
      const user = await getUserByToken(db, token);
      if (!user) {
        res.status(401).json({
          error: 'INVALID_TOKEN',
          message: 'Invalid or expired Bearer token.',
        });
        return;
      }
      req.user = user;
      req.rawToken = token;
      next();
    } catch (err) {
      next(err);
    }
  };
}
