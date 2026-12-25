import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import { CONFIG, PROJECT_ROOT } from './config.js';
import { createDatabase } from './db/index.js';
import { initSchema } from './db/schema.js';
import { seedDatabase } from './db/seed.js';
import { OrderSimulator } from './commerce/simulator.js';
import { CommerceService } from './commerce/service.js';
import { createAuthRouter } from './routes/auth.js';
import { createCommerceRouter } from './routes/commerce.js';
import { createGroupOrderRouter } from './routes/group.js';
import { createMcpRouter } from './mcp/router.js';
import { createAgentRouter } from './agent/router.js';

export async function createApp(opts?: {
  sqlitePath?: string;
  databaseUrl?: string;
  orderStepMs?: number;
}) {
  const db = createDatabase({
    sqlitePath: opts?.sqlitePath,
    databaseUrl: opts?.databaseUrl,
  });

  await initSchema(db);
  const seeded = await seedDatabase(db);

  const simulator = new OrderSimulator(db, opts?.orderStepMs ?? CONFIG.orderStepMs);
  await simulator.resumeActiveOrders();

  const service = new CommerceService(db, simulator);

  const app = express();
  app.use(cors({ origin: CONFIG.corsOrigin === '*' ? true : CONFIG.corsOrigin.split(',') }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', async (_req, res) => {
    const stats = await service.getStats();
    res.json({
      status: 'ok',
      service: 'twiggy-genie',
      db: db.dialect,
      gemini_configured: Boolean(CONFIG.geminiApiKey),
      gemini_model: CONFIG.geminiModel,
      stats,
      timestamp: new Date().toISOString(),
    });
  });

  // Mount API routers
  app.use('/api', createAuthRouter(db));
  app.use('/api', createCommerceRouter(db, service, simulator));
  app.use('/api', createGroupOrderRouter(db, service));
  app.use('/api', createAgentRouter(db, service));

  // Mount remote Streamable HTTP MCP server at /mcp
  app.use('/mcp', createMcpRouter(db, service));

  // Serve built React SPA in production
  const clientDist = path.join(PROJECT_ROOT, 'dist', 'client');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api|\/mcp).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // Global error handler
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[Server] Unhandled error:', err);
    if (res.headersSent) return;
    res.status(500).json({
      error: 'INTERNAL_ERROR',
      message: err instanceof Error ? err.message : 'Internal server error',
    });
  });

  return { app, db, service, simulator, seeded };
}

async function start() {
  const { app, seeded, db, simulator } = await createApp();
  const server = app.listen(CONFIG.port, () => {
    console.log(
      `🚀 Twiggy Genie running on http://localhost:${CONFIG.port} | DB: ${db.dialect} (${seeded.restaurants} restaurants, ${seeded.dishes} dishes) | MCP: /mcp | Gemini: ${CONFIG.geminiApiKey ? CONFIG.geminiModel : 'not configured'}`,
    );
  });

  const shutdown = async () => {
    simulator.shutdown();
    server.close();
    await db.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

// Run only when executed directly
const isDirect =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

if (isDirect) {
  start().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
