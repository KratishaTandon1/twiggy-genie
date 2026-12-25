import { Router } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { DbClient } from '../db/index.js';
import type { CommerceService } from '../commerce/service.js';
import { requireAuth, type AuthenticatedRequest } from '../security/auth.js';
import { createTwiggyMcpServer, MCP_TOOL_NAMES } from './tools.js';

/**
 * Stateless Streamable HTTP MCP endpoint mounted at /mcp.
 * Each request authenticates via Authorization: Bearer <token> and runs
 * a per-user McpServer bound strictly to that user's identity & safety profile.
 */
export function createMcpRouter(db: DbClient, service: CommerceService): Router {
  const router = Router();

  router.get('/info', (_req, res) => {
    res.json({
      name: 'twiggy-genie-mcp',
      version: '1.0.0',
      transport: 'Streamable HTTP (stateless)',
      endpoint: '/mcp',
      auth: 'Authorization: Bearer <token>',
      token_endpoint: 'POST /api/eval/token',
      tools: MCP_TOOL_NAMES,
    });
  });

  router.post('/', requireAuth(db), async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const mcpServer = createTwiggyMcpServer(service, user);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    res.on('close', () => {
      transport.close().catch(() => {});
      mcpServer.close().catch(() => {});
    });

    try {
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error('[MCP] Error handling request:', err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal MCP server error' },
          id: null,
        });
      }
    }
  });

  router.get('/', (_req, res) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Stateless Streamable HTTP MCP server: use POST /mcp with Authorization: Bearer <token>.',
      },
      id: null,
    });
  });

  router.delete('/', (_req, res) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Session termination is not needed in stateless mode.',
      },
      id: null,
    });
  });

  return router;
}
