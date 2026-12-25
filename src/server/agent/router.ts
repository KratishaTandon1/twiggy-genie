import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/index.js';
import type { CommerceService } from '../commerce/service.js';
import { requireAuth, type AuthenticatedRequest } from '../security/auth.js';
import { runGenieAgent } from './gemini.js';
import { CONFIG } from '../config.js';

const chatSchema = z.object({
  message: z.string().min(1).max(1000),
  session_id: z.string().min(1).max(64).default('default'),
});

export function createAgentRouter(db: DbClient, service: CommerceService): Router {
  const router = Router();
  const auth = requireAuth(db);

  router.get('/chat/history', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const sessionId = String(req.query.session_id || 'default');
      const rows = await db.query<{
        id: string;
        role: string;
        content: string;
        tool_trace_json: string | null;
        created_at: string;
      }>(
        `SELECT id, role, content, tool_trace_json, created_at
         FROM chat_messages
         WHERE user_id = ? AND session_id = ?
         ORDER BY created_at ASC`,
        [req.user!.id, sessionId],
      );
      res.json({
        configured: Boolean(CONFIG.geminiApiKey),
        model: CONFIG.geminiModel,
        messages: rows.map((r) => ({
          id: r.id,
          role: r.role,
          content: r.content,
          tool_trace: r.tool_trace_json ? JSON.parse(r.tool_trace_json) : [],
          created_at: r.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/chat/history', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const sessionId = String(req.query.session_id || 'default');
      await db.run('DELETE FROM chat_messages WHERE user_id = ? AND session_id = ?', [
        req.user!.id,
        sessionId,
      ]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Streaming SSE endpoint for Genie chat
  router.post('/chat/stream', auth, async (req: AuthenticatedRequest, res) => {
    const parsed = chatSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    const user = req.user!;
    const { message, session_id: sessionId } = parsed.data;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const historyRows = await db.query<{ role: string; content: string }>(
        `SELECT role, content FROM chat_messages
         WHERE user_id = ? AND session_id = ?
         ORDER BY created_at ASC`,
        [user.id, sessionId],
      );

      const history = historyRows.map((h) => ({
        role: (h.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
        content: h.content,
      }));

      // Save user message immediately
      const userMsgId = `msg_${crypto.randomBytes(8).toString('hex')}`;
      await db.run(
        `INSERT INTO chat_messages (id, user_id, session_id, role, content, tool_trace_json, created_at)
         VALUES (?, ?, ?, 'user', ?, NULL, ?)`,
        [userMsgId, user.id, sessionId, message, new Date().toISOString()],
      );

      const result = await runGenieAgent(
        service,
        { user, history, message },
        (ev) => {
          send(ev.type, ev);
        },
      );

      // Save assistant message with tool trace
      const assistantMsgId = `msg_${crypto.randomBytes(8).toString('hex')}`;
      await db.run(
        `INSERT INTO chat_messages (id, user_id, session_id, role, content, tool_trace_json, created_at)
         VALUES (?, ?, ?, 'assistant', ?, ?, ?)`,
        [
          assistantMsgId,
          user.id,
          sessionId,
          result.text,
          JSON.stringify(result.trace),
          new Date().toISOString(),
        ],
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Agent error';
      console.error('[GenieAgent] Error:', msg);
      send('error', { type: 'error', message: msg });
    } finally {
      res.end();
    }
  });

  return router;
}
