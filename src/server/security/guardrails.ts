import crypto from 'node:crypto';
import { CONFIG, type Diet } from '../config.js';

export interface DishRecord {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface RestaurantRecord {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface GuardrailViolation {
  code:
    | 'RESTAURANT_CLOSED'
    | 'DIET_VIOLATION'
    | 'ALLERGEN_VIOLATION'
    | 'DIFFERENT_RESTAURANT'
    | 'HIGH_VALUE_RECONFIRM_REQUIRED'
    | 'BUDGET_EXCEEDED'
    | 'INVALID_CONFIRMATION'
    | 'EXPIRED_CONFIRMATION'
    | 'CONSUMED_CONFIRMATION'
    | 'CART_MISMATCH'
    | 'EMPTY_CART'
    | 'NOT_CANCELLABLE';
  message: string;
  details?: Record<string, unknown>;
}

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  dairy: 'dairy',
  milk: 'dairy',
  cheese: 'dairy',
  butter: 'dairy',
  ghee: 'dairy',
  paneer: 'dairy',
  cream: 'dairy',
  yogurt: 'dairy',
  curd: 'dairy',
  lactose: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  maida: 'gluten',
  soy: 'soy',
  soya: 'soy',
  tofu: 'soy',
  egg: 'egg',
  eggs: 'egg',
  tree_nut: 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  tree_nuts: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  pistachio: 'tree_nut',
  walnut: 'tree_nut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
};

// Extra dish-name heuristic as defense-in-depth alongside explicit dish.allergens
const DISH_NAME_ALLERGEN_HINTS: Record<string, RegExp> = {
  shellfish: /\b(prawn|prawns|shrimp|crab|lobster|calamari|squid|mussel|oyster)\b/i,
  egg: /\b(egg|eggs|omelette|anda|bhurji)\b/i,
  peanut: /\b(peanut|peanuts|groundnut|satay)\b/i,
  tree_nut: /\b(cashew|kaju|almond|badam|pistachio|pista|walnut|hazelnut)\b/i,
  soy: /\b(soy|soya|tofu|edamame|miso)\b/i,
};

export function normalizeAllergen(raw: string): string {
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (ALLERGEN_SYNONYMS[key]) return ALLERGEN_SYNONYMS[key];
  const noUnderscore = key.replace(/_/g, '');
  if (ALLERGEN_SYNONYMS[noUnderscore]) return ALLERGEN_SYNONYMS[noUnderscore];
  return key;
}

export function isDishAllowedForDiet(dish: Pick<DishRecord, 'veg_type' | 'jain_friendly'>, diet: Diet): boolean {
  const v = dish.veg_type.toLowerCase();
  switch (diet) {
    case 'jain':
      return v === 'veg' && Boolean(dish.jain_friendly);
    case 'veg':
      return v === 'veg';
    case 'eggetarian':
      return v === 'veg' || v === 'egg';
    case 'nonveg':
    default:
      return true;
  }
}

export function getMatchingAllergens(
  dish: Pick<DishRecord, 'name' | 'allergens' | 'veg_type'>,
  userAllergens: string[],
): string[] {
  const normalizedUser = new Set(userAllergens.map(normalizeAllergen));
  const dishAllergens = new Set((dish.allergens ?? []).map(normalizeAllergen));

  // If dish is typed as egg, guarantee 'egg' allergen is treated as present
  if (dish.veg_type.toLowerCase() === 'egg') {
    dishAllergens.add('egg');
  }

  const hits = new Set<string>();
  for (const a of dishAllergens) {
    if (normalizedUser.has(a)) hits.add(a);
  }

  // Defense-in-depth: also catch obvious dish-name allergen keywords
  for (const userA of normalizedUser) {
    const regex = DISH_NAME_ALLERGEN_HINTS[userA];
    if (regex && regex.test(dish.name)) {
      hits.add(userA);
    }
  }

  return Array.from(hits);
}

export function checkDishSafety(
  dish: DishRecord,
  restaurant: RestaurantRecord,
  profile: { diet: Diet; allergens: string[] },
): GuardrailViolation | null {
  if (!restaurant.is_open) {
    return {
      code: 'RESTAURANT_CLOSED',
      message: `${restaurant.name} (${restaurant.id}) is currently closed and cannot accept orders.`,
      details: { restaurant_id: restaurant.id, open_hours: restaurant.open_hours },
    };
  }

  if (!isDishAllowedForDiet(dish, profile.diet)) {
    const reason =
      profile.diet === 'jain' && dish.veg_type === 'veg'
        ? 'not Jain-friendly (may contain onion/garlic/root vegetables)'
        : `marked as "${dish.veg_type}"`;
    return {
      code: 'DIET_VIOLATION',
      message: `Blocked by diet guardrail: "${dish.name}" (${dish.id}) is ${reason}, which violates your "${profile.diet}" profile.`,
      details: { dish_id: dish.id, dish_veg_type: dish.veg_type, jain_friendly: dish.jain_friendly, user_diet: profile.diet },
    };
  }

  const matchedAllergens = getMatchingAllergens(dish, profile.allergens);
  if (matchedAllergens.length > 0) {
    return {
      code: 'ALLERGEN_VIOLATION',
      message: `Blocked by allergen guardrail: "${dish.name}" (${dish.id}) contains allergen(s): ${matchedAllergens.join(', ')}.`,
      details: { dish_id: dish.id, dish_allergens: dish.allergens, matched_allergens: matchedAllergens },
    };
  }

  return null;
}

export function computeCartHash(
  restaurantId: string,
  items: { dish_id: string; quantity: number; unit_price: number }[],
): string {
  const canonical = items
    .slice()
    .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
    .map((i) => `${i.dish_id}:${i.quantity}:${i.unit_price}`)
    .join('|');
  return crypto.createHash('sha256').update(`${restaurantId}#${canonical}`).digest('hex').slice(0, 32);
}

export function isHighValueOrder(totalAmount: number): boolean {
  return totalAmount > CONFIG.highValueThreshold;
}
