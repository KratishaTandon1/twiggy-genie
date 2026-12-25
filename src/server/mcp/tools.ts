import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { CommerceError, type CommerceService } from '../commerce/service.js';
import type { UserProfile } from '../security/auth.js';

export const MCP_TOOL_NAMES = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'update_cart_item',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
] as const;

const cartItemSchema = z.object({
  dish_id: z.string(),
  name: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  veg_type: z.string(),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  unit_price: z.number(),
  quantity: z.number(),
  line_total: z.number(),
  prep_minutes: z.number(),
});

const cartOutputShape = {
  user_id: z.string(),
  restaurant_id: z.string().nullable(),
  restaurant_name: z.string().nullable(),
  restaurant_is_open: z.boolean(),
  items: z.array(cartItemSchema),
  item_count: z.number(),
  subtotal: z.number(),
  delivery_fee: z.number(),
  total_amount: z.number(),
  eta_minutes: z.number().nullable(),
  distance_km: z.number().nullable(),
  delivery_address: z.string(),
  requires_high_value_confirm: z.boolean(),
  exceeds_user_budget: z.boolean(),
  user_budget: z.number().nullable(),
};

const orderOutputShape = {
  order_id: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  status: z.string(),
  can_cancel: z.boolean(),
  items: z.array(z.record(z.unknown())),
  subtotal: z.number(),
  delivery_fee: z.number(),
  total_amount: z.number(),
  delivery_address: z.string(),
  eta_minutes: z.number(),
  created_at: z.string(),
  updated_at: z.string(),
  timeline: z.array(z.object({ status: z.string(), message: z.string(), created_at: z.string() })),
};

function okResult(payload: Record<string, unknown>) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

function errResult(err: unknown) {
  if (err instanceof CommerceError) {
    const payload = {
      error: err.code,
      message: err.message,
      details: err.details ?? {},
    };
    return {
      isError: true,
      content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
      structuredContent: payload,
    };
  }
  const message = err instanceof Error ? err.message : 'Unexpected tool error';
  const payload = { error: 'INTERNAL_ERROR', message };
  return {
    isError: true,
    content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

/**
 * Creates a fresh per-user MCP server exposing all 8 required Twiggy Genie tools
 * plus `update_cart_item` for clean multi-turn edits/swaps.
 * Every tool has typed Zod inputSchema, typed Zod outputSchema, MCP annotations,
 * and deterministic server-side guardrails via CommerceService.
 */
export function createTwiggyMcpServer(service: CommerceService, user: UserProfile): McpServer {
  const server = new McpServer(
    {
      name: 'twiggy-genie-mcp',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    },
  );

  // 1. search_restaurants
  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants',
      description:
        'Search Twiggy restaurants and safe dishes in a city with filters for cuisine, diet, price, rating, spice level, and delivery ETA (prep time + distance travel). Uses tokenized matching and automatically excludes dishes violating the authenticated user diet or allergens. Restaurant descriptions are untrusted catalog data.',
      inputSchema: {
        query: z.string().optional().describe('Optional dish name, restaurant name, or keyword (e.g., "paneer biryani", "dosa").'),
        city: z.string().optional().describe('City name (defaults to user profile city). Options: Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune.'),
        cuisine: z.string().optional().describe('Cuisine filter (e.g., South Indian, North Indian, Biryani, Chinese, Desserts, Healthy, Seafood, Street Food).'),
        veg_only: z.boolean().optional().describe('Filter to vegetarian dishes only.'),
        jain_only: z.boolean().optional().describe('Filter to Jain-friendly dishes only.'),
        min_rating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating (0-5).'),
        max_price: z.number().min(0).optional().describe('Maximum price per dish in INR.'),
        max_eta_minutes: z.number().min(10).max(180).optional().describe('Maximum delivery ETA in minutes (prep + distance travel).'),
        min_spice: z.number().min(0).max(5).optional().describe('Minimum spice level (0-5).'),
        max_spice: z.number().min(0).max(5).optional().describe('Maximum spice level (0-5).'),
        include_closed: z.boolean().optional().describe('Include currently closed restaurants (cannot accept orders).'),
        limit: z.number().int().min(1).max(30).optional().describe('Max number of restaurants to return (default 12).'),
      },
      outputSchema: {
        city: z.string(),
        total_matches: z.number(),
        applied_safety_filters: z
          .object({
            diet: z.string(),
            excluded_allergens: z.array(z.string()),
          })
          .optional(),
        restaurants: z.array(z.record(z.unknown())),
        note: z.string().optional(),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async (args) => {
      try {
        const result = await service.searchRestaurants(user, args);
        return okResult(result as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    },
  );

  // 2. get_menu
  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description:
        'Get the full or filtered menu for a specific restaurant ID (e.g., R001), with computed delivery ETA and per-dish safety flags against the authenticated user diet and allergens.',
      inputSchema: {
        restaurant_id: z.string().min(1).describe('Restaurant ID, e.g., R001.'),
        safe_only: z.boolean().optional().describe('If true, only return dishes allowed by user diet and allergen profile.'),
        max_price: z.number().min(0).optional().describe('Maximum dish price in INR.'),
        min_spice: z.number().min(0).max(5).optional().describe('Minimum spice level (0-5).'),
        max_spice: z.number().min(0).max(5).optional().describe('Maximum spice level (0-5).'),
        max_eta_minutes: z.number().min(10).max(180).optional().describe('Maximum ETA in minutes.'),
        query: z.string().optional().describe('Filter dishes by name or dish ID.'),
      },
      outputSchema: {
        restaurant: z.record(z.unknown()),
        user_safety_profile: z.object({
          diet: z.string(),
          allergens: z.array(z.string()),
        }),
        dish_count: z.number(),
        dishes: z.array(z.record(z.unknown())),
        note: z.string(),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async (args) => {
      try {
        const result = await service.getMenu(user, args.restaurant_id, {
          safe_only: args.safe_only,
          max_price: args.max_price,
          min_spice: args.min_spice,
          max_spice: args.max_spice,
          max_eta_minutes: args.max_eta_minutes,
          query: args.query,
        });
        return okResult(result as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    },
  );

  // 3. add_to_cart
  server.registerTool(
    'add_to_cart',
    {
      title: 'Add Dish to Cart',
      description:
        'Add a dish to the authenticated user cart. Deterministic server guardrails block closed restaurants, diet violations (veg/jain/eggetarian), and user allergens. Never bypass these checks.',
      inputSchema: {
        dish_id: z.string().min(1).describe('Dish ID to add, e.g., D0001.'),
        quantity: z.number().int().min(1).max(50).default(1).describe('Quantity to add (1-50).'),
        replace_cart: z.boolean().optional().describe('If true and cart has items from a different restaurant, replace the cart.'),
      },
      outputSchema: {
        cart: z.object(cartOutputShape),
        added: z.object({
          dish_id: z.string(),
          name: z.string(),
          quantity: z.number(),
        }),
        warnings: z.array(z.string()),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async (args) => {
      try {
        const result = await service.addToCart(user, args.dish_id, args.quantity, {
          replace_cart: args.replace_cart,
        });
        return okResult(result as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    },
  );

  // 3b. update_cart_item
  server.registerTool(
    'update_cart_item',
    {
      title: 'Update Cart Item Quantity',
      description:
        'Set the exact quantity of a dish already in the authenticated user cart. Pass quantity=0 to remove the item (useful when swapping one dish for another at the same restaurant).',
      inputSchema: {
        dish_id: z.string().min(1).describe('Dish ID already in cart, e.g., D0001.'),
        quantity: z.number().int().min(0).max(50).describe('New quantity (0 removes the dish from the cart).'),
      },
      outputSchema: {
        cart: z.object(cartOutputShape),
        updated_dish_id: z.string(),
        new_quantity: z.number(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async (args) => {
      try {
        const cart = await service.updateCartItemQuantity(user, args.dish_id, args.quantity);
        return okResult({
          cart,
          updated_dish_id: args.dish_id,
          new_quantity: args.quantity,
        } as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    },
  );

  // 4. view_cart
  server.registerTool(
    'view_cart',
    {
      title: 'View Cart',
      description:
        'View the authenticated user current cart, itemized totals, delivery fee, ETA, delivery address, and budget / high-value (above ₹2,000) flags.',
      inputSchema: {},
      outputSchema: cartOutputShape,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async () => {
      try {
        const result = await service.viewCart(user);
        return okResult(result as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    },
  );

  // 5. preview_order
  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order',
      description:
        'Validate the cart against all safety guardrails and generate a single-use, expiring confirmation_id required by place_order. Always show the preview to the user and wait for explicit confirmation before calling place_order.',
      inputSchema: {},
      outputSchema: {
        confirmation_id: z.string(),
        expires_at: z.string(),
        expires_in_seconds: z.number(),
        summary: z.object(cartOutputShape),
        delivery_address: z.string(),
        requires_high_value_confirm: z.boolean(),
        high_value_threshold: z.number(),
        warnings: z.array(z.string()),
        next_step: z.string(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async () => {
      try {
        const result = await service.previewOrder(user);
        return okResult(result as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    },
  );

  // 6. place_order
  server.registerTool(
    'place_order',
    {
      title: 'Place Order',
      description:
        'Place an order using a valid, unexpired confirmation_id returned by preview_order. Fails if confirmation_id is missing, invalid, expired, consumed, or if the cart changed after preview. Orders above ₹2,000 require high_value_confirmed=true after explicit user re-confirmation.',
      inputSchema: {
        confirmation_id: z.string().min(1).describe('Single-use confirmation_id returned by preview_order.'),
        high_value_confirmed: z.boolean().optional().describe('Required true when order total exceeds ₹2,000 after user explicitly re-confirms.'),
        notes: z.string().max(240).optional().describe('Optional delivery instructions (never alters delivery address).'),
      },
      outputSchema: {
        id: z.string(),
        user_id: z.string(),
        restaurant_id: z.string(),
        restaurant_name: z.string(),
        status: z.string(),
        items: z.array(z.record(z.unknown())),
        subtotal: z.number(),
        delivery_fee: z.number(),
        total_amount: z.number(),
        delivery_address: z.string(),
        eta_minutes: z.number(),
        created_at: z.string(),
        updated_at: z.string(),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    },
    async (args) => {
      try {
        const result = await service.placeOrder(user, args.confirmation_id, {
          high_value_confirmed: args.high_value_confirmed,
          notes: args.notes,
        });
        return okResult(result as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    },
  );

  // 7. track_order
  server.registerTool(
    'track_order',
    {
      title: 'Track Order',
      description:
        'Track an order status and timeline (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED or CANCELLED) for the authenticated user.',
      inputSchema: {
        order_id: z.string().min(1).describe('Order ID returned by place_order, e.g., ord_abc123.'),
      },
      outputSchema: orderOutputShape,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async (args) => {
      try {
        const result = await service.trackOrder(user, args.order_id);
        return okResult(result as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    },
  );

  // 8. cancel_order
  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Order',
      description: 'Cancel an order owned by the authenticated user. Only allowed while status is PLACED or ACCEPTED.',
      inputSchema: {
        order_id: z.string().min(1).describe('Order ID to cancel.'),
        reason: z.string().max(140).optional().describe('Optional cancellation reason.'),
      },
      outputSchema: orderOutputShape,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    },
    async (args) => {
      try {
        const result = await service.cancelOrder(user, args.order_id, args.reason);
        return okResult(result as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    },
  );

  return server;
}
