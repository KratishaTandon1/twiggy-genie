import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/index.js';
import { CommerceError, type CommerceService } from '../commerce/service.js';
import type { OrderSimulator } from '../commerce/simulator.js';
import { requireAuth, type AuthenticatedRequest } from '../security/auth.js';

function handleErr(err: unknown, res: any, next: any) {
  if (err instanceof CommerceError) {
    res.status(err.status).json({ error: err.code, message: err.message, details: err.details });
    return;
  }
  next(err);
}

export function createCommerceRouter(
  db: DbClient,
  service: CommerceService,
  simulator: OrderSimulator,
): Router {
  const router = Router();
  const auth = requireAuth(db);

  // Public restaurant search works authenticated (uses user profile) or unauthenticated with defaults
  router.get('/restaurants', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await service.searchRestaurants(req.user!, {
        query: req.query.query as string | undefined,
        city: req.query.city as string | undefined,
        cuisine: req.query.cuisine as string | undefined,
        veg_only: req.query.veg_only === 'true',
        jain_only: req.query.jain_only === 'true',
        min_rating: req.query.min_rating ? Number(req.query.min_rating) : undefined,
        max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
        max_eta_minutes: req.query.max_eta_minutes ? Number(req.query.max_eta_minutes) : undefined,
        min_spice: req.query.min_spice ? Number(req.query.min_spice) : undefined,
        max_spice: req.query.max_spice ? Number(req.query.max_spice) : undefined,
        include_closed: req.query.include_closed === 'true',
        limit: req.query.limit ? Number(req.query.limit) : 25,
      });
      res.json(result);
    } catch (err) {
      handleErr(err, res, next);
    }
  });

  router.get('/restaurants/:id/menu', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await service.getMenu(req.user!, String(req.params.id), {
        safe_only: req.query.safe_only === 'true',
        max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
        min_spice: req.query.min_spice ? Number(req.query.min_spice) : undefined,
        max_spice: req.query.max_spice ? Number(req.query.max_spice) : undefined,
        max_eta_minutes: req.query.max_eta_minutes ? Number(req.query.max_eta_minutes) : undefined,
        query: req.query.query as string | undefined,
      });
      res.json(result);
    } catch (err) {
      handleErr(err, res, next);
    }
  });

  // Cart endpoints
  router.get('/cart', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await service.viewCart(req.user!));
    } catch (err) {
      handleErr(err, res, next);
    }
  });

  router.post('/cart/items', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z
        .object({
          dish_id: z.string().min(1),
          quantity: z.number().int().min(1).max(50).default(1),
          replace_cart: z.boolean().optional(),
        })
        .parse(req.body ?? {});
      res.status(201).json(
        await service.addToCart(req.user!, body.dish_id, body.quantity, {
          replace_cart: body.replace_cart,
        }),
      );
    } catch (err) {
      handleErr(err, res, next);
    }
  });

  router.patch('/cart/items/:dishId', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z.object({ quantity: z.number().int().min(0).max(50) }).parse(req.body ?? {});
      res.json(await service.updateCartItemQuantity(req.user!, String(req.params.dishId), body.quantity));
    } catch (err) {
      handleErr(err, res, next);
    }
  });

  router.delete('/cart/items/:dishId', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await service.removeFromCart(req.user!, String(req.params.dishId)));
    } catch (err) {
      handleErr(err, res, next);
    }
  });

  router.delete('/cart', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await service.clearCart(req.user!));
    } catch (err) {
      handleErr(err, res, next);
    }
  });

  // Order preview, place, list, track, cancel
  router.post('/orders/preview', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await service.previewOrder(req.user!));
    } catch (err) {
      handleErr(err, res, next);
    }
  });

  router.post('/orders', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z
        .object({
          confirmation_id: z.string().min(1),
          high_value_confirmed: z.boolean().optional(),
          notes: z.string().max(240).optional(),
        })
        .parse(req.body ?? {});
      res.status(201).json(
        await service.placeOrder(req.user!, body.confirmation_id, {
          high_value_confirmed: body.high_value_confirmed,
          notes: body.notes,
        }),
      );
    } catch (err) {
      handleErr(err, res, next);
    }
  });

  router.get('/orders', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ orders: await service.listOrders(req.user!) });
    } catch (err) {
      handleErr(err, res, next);
    }
  });

  router.get('/orders/:id', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await service.trackOrder(req.user!, String(req.params.id)));
    } catch (err) {
      handleErr(err, res, next);
    }
  });

  router.post('/orders/:id/cancel', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      res.json(await service.cancelOrder(req.user!, String(req.params.id), reason));
    } catch (err) {
      handleErr(err, res, next);
    }
  });

  // SSE stream for live updates across all of the authenticated user's orders
  router.get('/orders/stream/live', auth, (req: AuthenticatedRequest, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const userId = req.user!.id;
    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    send('connected', { user_id: userId });

    const unsubscribe = simulator.onUserOrderUpdate(userId, (ev) => {
      send('order_update', ev);
    });

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 20_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  // SSE stream for a single order
  router.get('/orders/:id/stream', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const orderId = String(req.params.id);
      const snapshot = await service.trackOrder(req.user!, orderId);

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const send = (event: string, data: unknown) => {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      send('snapshot', snapshot);

      const unsubscribe = simulator.onOrderUpdate(orderId, (ev) => {
        if (ev.user_id !== req.user!.id) return;
        send('order_update', ev);
      });

      const keepAlive = setInterval(() => {
        res.write(': ping\n\n');
      }, 20_000);

      req.on('close', () => {
        clearInterval(keepAlive);
        unsubscribe();
      });
    } catch (err) {
      handleErr(err, res, next);
    }
  });

  router.get('/security/events', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const events = await service.getRecentSecurityEvents(req.user!.id);
      res.json({ events });
    } catch (err) {
      handleErr(err, res, next);
    }
  });

  return router;
}
