import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/index.js';
import { CommerceError, type CommerceService } from '../commerce/service.js';
import { getUserById, requireAuth, type AuthenticatedRequest } from '../security/auth.js';
import { checkDishSafety } from '../security/guardrails.js';

export function createGroupOrderRouter(db: DbClient, service: CommerceService): Router {
  const router = Router();
  const auth = requireAuth(db);

  // Host creates a shareable group order bound to a restaurant + host safety rules
  router.post('/group-orders', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z
        .object({
          restaurant_id: z.string().min(1),
          title: z.string().min(1).max(80).optional(),
        })
        .parse(req.body ?? {});

      const user = req.user!;
      const menu = await service.getMenu(user, body.restaurant_id);
      if (!menu.restaurant.is_open) {
        res.status(422).json({
          error: 'RESTAURANT_CLOSED',
          message: `${menu.restaurant.name} is closed and cannot accept group orders.`,
        });
        return;
      }

      const id = `grp_${crypto.randomBytes(5).toString('hex')}`;
      const title = body.title?.trim() || `${user.name}'s ${menu.restaurant.name} order`;
      const now = new Date().toISOString();

      await db.run(
        `INSERT INTO group_orders (id, host_user_id, host_name, restaurant_id, restaurant_name, title, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?)`,
        [id, user.id, user.name, menu.restaurant.id, menu.restaurant.name, title, now],
      );

      res.status(201).json({
        group_id: id,
        title,
        restaurant_id: menu.restaurant.id,
        restaurant_name: menu.restaurant.name,
        host_name: user.name,
        share_path: `/?group=${id}`,
        status: 'OPEN',
        created_at: now,
      });
    } catch (err) {
      if (err instanceof CommerceError) {
        res.status(err.status).json({ error: err.code, message: err.message });
        return;
      }
      next(err);
    }
  });

  // List host's own group orders
  router.get('/group-orders', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const groups = await db.query<{
        id: string;
        title: string;
        restaurant_id: string;
        restaurant_name: string;
        status: string;
        created_at: string;
      }>(
        'SELECT id, title, restaurant_id, restaurant_name, status, created_at FROM group_orders WHERE host_user_id = ? ORDER BY created_at DESC LIMIT 10',
        [req.user!.id],
      );
      res.json({ groups });
    } catch (err) {
      next(err);
    }
  });

  // Public shareable group order view (never exposes host email, tokens, or address)
  router.get('/group-orders/:id', async (req, res, next) => {
    try {
      const groupId = String(req.params.id).trim();
      const group = await db.queryOne<{
        id: string;
        host_user_id: string;
        host_name: string;
        restaurant_id: string;
        restaurant_name: string;
        title: string;
        status: string;
        created_at: string;
      }>('SELECT * FROM group_orders WHERE id = ?', [groupId]);

      if (!group) {
        res.status(404).json({ error: 'GROUP_NOT_FOUND', message: 'Group order link not found.' });
        return;
      }

      const host = await getUserById(db, group.host_user_id);
      if (!host) {
        res.status(404).json({ error: 'HOST_NOT_FOUND', message: 'Group host not found.' });
        return;
      }

      const menu = await service.getMenu(host, group.restaurant_id);
      const items = await db.query<{
        id: string;
        member_name: string;
        dish_id: string;
        dish_name: string;
        unit_price: number;
        quantity: number;
        created_at: string;
      }>(
        'SELECT id, member_name, dish_id, dish_name, unit_price, quantity, created_at FROM group_order_items WHERE group_id = ? ORDER BY created_at ASC',
        [groupId],
      );

      const subtotal = items.reduce((s, i) => s + Number(i.unit_price) * Number(i.quantity), 0);

      res.json({
        group: {
          id: group.id,
          title: group.title,
          host_name: group.host_name,
          restaurant_id: group.restaurant_id,
          restaurant_name: group.restaurant_name,
          status: group.status,
          safety_rules: {
            diet: host.diet,
            allergens: host.allergens,
          },
          created_at: group.created_at,
        },
        restaurant: menu.restaurant,
        dishes: menu.dishes,
        items: items.map((i) => ({
          ...i,
          unit_price: Number(i.unit_price),
          quantity: Number(i.quantity),
          line_total: Number(i.unit_price) * Number(i.quantity),
        })),
        subtotal,
      });
    } catch (err) {
      next(err);
    }
  });

  // Anyone with the share link can add a dish (guardrails enforce host's diet & allergen safety!)
  router.post('/group-orders/:id/items', async (req, res, next) => {
    try {
      const groupId = String(req.params.id).trim();
      const body = z
        .object({
          member_name: z.string().min(1).max(40),
          dish_id: z.string().min(1),
          quantity: z.number().int().min(1).max(10).default(1),
        })
        .parse(req.body ?? {});

      const group = await db.queryOne<{
        id: string;
        host_user_id: string;
        restaurant_id: string;
        status: string;
      }>('SELECT id, host_user_id, restaurant_id, status FROM group_orders WHERE id = ?', [groupId]);

      if (!group) {
        res.status(404).json({ error: 'GROUP_NOT_FOUND', message: 'Group order not found.' });
        return;
      }
      if (group.status !== 'OPEN') {
        res.status(409).json({ error: 'GROUP_CLOSED', message: 'This group order is no longer accepting items.' });
        return;
      }

      const host = await getUserById(db, group.host_user_id);
      if (!host) {
        res.status(404).json({ error: 'HOST_NOT_FOUND', message: 'Group host not found.' });
        return;
      }

      const menu = await service.getMenu(host, group.restaurant_id);
      const dish = menu.dishes.find((d) => d.id === body.dish_id.trim());
      if (!dish) {
        res.status(400).json({
          error: 'DISH_NOT_IN_RESTAURANT',
          message: `Dish ${body.dish_id} does not belong to ${menu.restaurant.name}.`,
        });
        return;
      }

      const violation = checkDishSafety(
        dish,
        {
          id: menu.restaurant.id,
          name: menu.restaurant.name,
          city: menu.restaurant.city,
          cuisine: menu.restaurant.cuisine,
          description: menu.restaurant.description,
          lat: 0,
          lng: 0,
          rating: menu.restaurant.rating,
          open_hours: menu.restaurant.open_hours,
          is_open: menu.restaurant.is_open,
          price_band: menu.restaurant.price_band,
        },
        { diet: host.diet, allergens: host.allergens },
      );
      if (violation) {
        res.status(422).json({
          error: violation.code,
          message: violation.message,
          details: violation.details,
        });
        return;
      }

      const itemId = `git_${crypto.randomBytes(6).toString('hex')}`;
      await db.run(
        `INSERT INTO group_order_items (id, group_id, member_name, dish_id, dish_name, unit_price, quantity, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [itemId, groupId, body.member_name.trim(), dish.id, dish.name, dish.price, body.quantity, new Date().toISOString()],
      );

      res.status(201).json({ ok: true, id: itemId });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/group-orders/:id/items/:itemId', async (req, res, next) => {
    try {
      await db.run('DELETE FROM group_order_items WHERE id = ? AND group_id = ?', [
        String(req.params.itemId),
        String(req.params.id),
      ]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Host imports all group order items into their authenticated cart
  router.post('/group-orders/:id/import', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const groupId = String(req.params.id).trim();
      const group = await db.queryOne<{
        id: string;
        host_user_id: string;
        restaurant_id: string;
      }>('SELECT id, host_user_id, restaurant_id FROM group_orders WHERE id = ?', [groupId]);

      if (!group || group.host_user_id !== req.user!.id) {
        res.status(403).json({ error: 'FORBIDDEN', message: 'Only the group host can import this order.' });
        return;
      }

      const items = await db.query<{ dish_id: string; quantity: number }>(
        'SELECT dish_id, quantity FROM group_order_items WHERE group_id = ?',
        [groupId],
      );
      if (items.length === 0) {
        res.status(400).json({ error: 'EMPTY_GROUP', message: 'No items have been added to this group order yet.' });
        return;
      }

      await service.clearCart(req.user!);
      for (const item of items) {
        await service.addToCart(req.user!, item.dish_id, Number(item.quantity), { replace_cart: true });
      }
      await db.run("UPDATE group_orders SET status = 'IMPORTED' WHERE id = ?", [groupId]);

      const cart = await service.viewCart(req.user!);
      res.json({ cart, imported_items: items.length });
    } catch (err) {
      if (err instanceof CommerceError) {
        res.status(err.status).json({ error: err.code, message: err.message });
        return;
      }
      next(err);
    }
  });

  return router;
}
