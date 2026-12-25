import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { DbClient } from '../db/index.js';
import { ACTIVE_LIFECYCLE, CONFIG, type OrderStatus } from '../config.js';

export interface OrderUpdateEvent {
  order_id: string;
  user_id: string;
  status: OrderStatus;
  message: string;
  timestamp: string;
}

const STATUS_MESSAGES: Record<OrderStatus, string> = {
  PLACED: 'Order received by restaurant.',
  ACCEPTED: 'Restaurant accepted your order!',
  PREPARING: 'Chef is freshly preparing your dishes.',
  OUT_FOR_DELIVERY: 'Delivery partner picked up your order and is on the way.',
  DELIVERED: 'Order delivered! Enjoy your meal.',
  CANCELLED: 'Order cancelled and refund initiated.',
};

export class OrderSimulator {
  private emitter = new EventEmitter();
  private timers = new Map<string, NodeJS.Timeout>();

  constructor(
    private db: DbClient,
    private stepMs: number = CONFIG.orderStepMs,
  ) {
    this.emitter.setMaxListeners(200);
  }

  onOrderUpdate(orderId: string, listener: (ev: OrderUpdateEvent) => void): () => void {
    const channel = `order:${orderId}`;
    this.emitter.on(channel, listener);
    return () => this.emitter.off(channel, listener);
  }

  onUserOrderUpdate(userId: string, listener: (ev: OrderUpdateEvent) => void): () => void {
    const channel = `user:${userId}`;
    this.emitter.on(channel, listener);
    return () => this.emitter.off(channel, listener);
  }

  emit(ev: OrderUpdateEvent): void {
    this.emitter.emit(`order:${ev.order_id}`, ev);
    this.emitter.emit(`user:${ev.user_id}`, ev);
  }

  scheduleNext(orderId: string, userId: string, currentStatus: OrderStatus): void {
    this.cancelTimer(orderId);
    if (this.stepMs <= 0) return;

    const idx = ACTIVE_LIFECYCLE.indexOf(currentStatus);
    if (idx === -1 || idx >= ACTIVE_LIFECYCLE.length - 1) return;

    const nextStatus = ACTIVE_LIFECYCLE[idx + 1];
    const timer = setTimeout(async () => {
      try {
        await this.advanceOrder(orderId, userId, nextStatus);
      } catch (err) {
        console.error(`[OrderSimulator] Failed to advance order ${orderId}:`, err);
      }
    }, this.stepMs);
    timer.unref?.();
    this.timers.set(orderId, timer);
  }

  async advanceOrder(orderId: string, userId: string, nextStatus: OrderStatus): Promise<boolean> {
    const row = await this.db.queryOne<{ status: string }>(
      'SELECT status FROM orders WHERE id = ? AND user_id = ?',
      [orderId, userId],
    );
    if (!row) return false;
    if (row.status === 'CANCELLED' || row.status === 'DELIVERED') {
      this.cancelTimer(orderId);
      return false;
    }

    const now = new Date().toISOString();
    const message = STATUS_MESSAGES[nextStatus] ?? `Order status updated to ${nextStatus}.`;

    await this.db.transaction(async (tx) => {
      await tx.run('UPDATE orders SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?', [
        nextStatus,
        now,
        orderId,
        userId,
      ]);
      await tx.run(
        'INSERT INTO order_events (id, order_id, status, message, created_at) VALUES (?, ?, ?, ?, ?)',
        [`evt_${crypto.randomBytes(8).toString('hex')}`, orderId, nextStatus, message, now],
      );
    });

    this.emit({ order_id: orderId, user_id: userId, status: nextStatus, message, timestamp: now });

    if (nextStatus !== 'DELIVERED' && nextStatus !== 'CANCELLED') {
      this.scheduleNext(orderId, userId, nextStatus);
    } else {
      this.cancelTimer(orderId);
    }
    return true;
  }

  cancelTimer(orderId: string): void {
    const existing = this.timers.get(orderId);
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(orderId);
    }
  }

  /** Resume active non-terminal orders after server restart. */
  async resumeActiveOrders(): Promise<void> {
    const active = await this.db.query<{ id: string; user_id: string; status: string }>(
      `SELECT id, user_id, status FROM orders WHERE status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY')`,
    );
    for (const o of active) {
      this.scheduleNext(o.id, o.user_id, o.status as OrderStatus);
    }
  }

  shutdown(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }
}
