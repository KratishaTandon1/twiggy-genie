import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, '../..');
export const DATA_DIR = path.join(PROJECT_ROOT, 'data', 'twiggy_genie_v1');

export const CONFIG = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  databaseUrl: process.env.DATABASE_URL?.trim() || '',
  sqlitePath: process.env.SQLITE_PATH?.trim() || path.join(PROJECT_ROOT, 'twiggy.db'),
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
  orderStepMs: Number(process.env.ORDER_STEP_MS || 12_000),
  confirmationTtlMs: Number(process.env.CONFIRMATION_TTL_MS || 10 * 60_000),
  highValueThreshold: Number(process.env.HIGH_VALUE_THRESHOLD || 2000),
  deliveryFeeFlat: 35,
  freeDeliveryAbove: 499,
};

export const VALID_DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export type Diet = (typeof VALID_DIETS)[number];

export const VALID_ALLERGENS = [
  'dairy',
  'egg',
  'gluten',
  'peanut',
  'shellfish',
  'soy',
  'tree_nut',
] as const;
export type Allergen = (typeof VALID_ALLERGENS)[number];

export const VALID_CITIES = [
  'Bengaluru',
  'Chennai',
  'Delhi',
  'Hyderabad',
  'Mumbai',
  'Pune',
] as const;
export type City = (typeof VALID_CITIES)[number];

export const CITY_CENTROIDS: Record<string, { lat: number; lng: number; defaultAddress: string }> = {
  Bengaluru: { lat: 12.968, lng: 77.5871, defaultAddress: 'MG Road, Indiranagar, Bengaluru' },
  Chennai: { lat: 13.0689, lng: 80.2747, defaultAddress: 'Nungambakkam High Rd, Chennai' },
  Delhi: { lat: 28.6225, lng: 77.2146, defaultAddress: 'Connaught Place, New Delhi' },
  Hyderabad: { lat: 17.3892, lng: 78.4804, defaultAddress: 'Banjara Hills Rd 12, Hyderabad' },
  Mumbai: { lat: 19.059, lng: 72.8782, defaultAddress: 'Bandra West, Mumbai' },
  Pune: { lat: 18.5116, lng: 73.8745, defaultAddress: 'FC Road, Shivajinagar, Pune' },
};

export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ACTIVE_LIFECYCLE: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

export const CANCELLABLE_STATUSES: OrderStatus[] = ['PLACED', 'ACCEPTED'];
