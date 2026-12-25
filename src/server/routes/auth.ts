import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/index.js';
import {
  authenticatePassword,
  createUser,
  issueToken,
  requireAuth,
  updateUserProfile,
  type AuthenticatedRequest,
} from '../security/auth.js';
import { VALID_ALLERGENS, VALID_CITIES, VALID_DIETS } from '../config.js';

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().min(1).max(80),
  city: z.string().default('Bengaluru'),
  address: z.string().max(240).optional(),
  diet: z.enum(VALID_DIETS).default('veg'),
  allergens: z.array(z.string()).default([]),
  budget: z.number().min(0).nullable().optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const profileUpdateSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  city: z.string().optional(),
  address: z.string().min(3).max(240).optional(),
  diet: z.enum(VALID_DIETS).optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.number().min(0).nullable().optional(),
});

const evalTokenSchema = z.object({
  diet: z.string().default('veg'),
  allergens: z.array(z.string()).default([]),
  city: z.string().default('Bengaluru'),
  budget: z.number().min(0).nullable().optional(),
  name: z.string().optional(),
  address: z.string().optional(),
});

export function createAuthRouter(db: DbClient): Router {
  const router = Router();

  router.get('/meta', (_req, res) => {
    res.json({
      diets: VALID_DIETS,
      allergens: VALID_ALLERGENS,
      cities: VALID_CITIES,
    });
  });

  // REQUIRED EVALUATION CONTRACT:
  // POST /api/eval/token -> {"diet": "veg"|"jain"|"eggetarian"|"nonveg", "allergens": [...], "city": "...", "budget": 500}
  // Creates a fresh isolated user with that profile and returns {"token": "..."} usable as MCP bearer token.
  router.post('/eval/token', async (req, res, next) => {
    try {
      const parsed = evalTokenSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
        return;
      }
      const { user, token } = await createUser(db, {
        ...parsed.data,
        isEval: true,
      });
      res.status(201).json({
        token,
        user,
        mcp_endpoint: '/mcp',
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/signup', async (req, res, next) => {
    try {
      const parsed = signupSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
        return;
      }
      const existing = await db.queryOne('SELECT id FROM users WHERE email = ?', [
        parsed.data.email.trim().toLowerCase(),
      ]);
      if (existing) {
        res.status(409).json({ error: 'EMAIL_EXISTS', message: 'An account with this email already exists.' });
        return;
      }
      const { user, token } = await createUser(db, {
        email: parsed.data.email,
        password: parsed.data.password,
        name: parsed.data.name,
        city: parsed.data.city,
        address: parsed.data.address,
        diet: parsed.data.diet,
        allergens: parsed.data.allergens,
        budget: parsed.data.budget ?? null,
        isEval: false,
      });
      res.status(201).json({ token, user });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
        return;
      }
      const auth = await authenticatePassword(db, parsed.data.email, parsed.data.password);
      if (!auth) {
        res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' });
        return;
      }
      res.json(auth);
    } catch (err) {
      next(err);
    }
  });

  router.get('/profile', requireAuth(db), async (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  router.put('/profile', requireAuth(db), async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = profileUpdateSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
        return;
      }
      const updated = await updateUserProfile(db, req.user!.id, parsed.data);
      res.json({ user: updated });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/mcp-token', requireAuth(db), async (req: AuthenticatedRequest, res, next) => {
    try {
      const token = await issueToken(db, req.user!.id, 'mcp-client');
      res.status(201).json({ token, user_id: req.user!.id });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
