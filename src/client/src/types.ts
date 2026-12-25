export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export interface UserProfile {
  id: string;
  email: string | null;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  budget: number | null;
  is_eval: boolean;
  created_at: string;
}

export interface CartItem {
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
}

export interface CartView {
  user_id: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_is_open: boolean;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  eta_minutes: number | null;
  distance_km: number | null;
  delivery_address: string;
  requires_high_value_confirm: boolean;
  exceeds_user_budget: boolean;
  user_budget: number | null;
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  expires_in_seconds: number;
  summary: CartView;
  delivery_address: string;
  requires_high_value_confirm: boolean;
  high_value_threshold: number;
  warnings: string[];
}

export interface OrderEvent {
  status: string;
  message: string;
  created_at: string;
}

export interface OrderRecord {
  order_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  can_cancel: boolean;
  items: { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number }[];
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  delivery_address: string;
  eta_minutes: number;
  created_at: string;
  updated_at: string;
  timeline?: OrderEvent[];
}

export interface ToolTraceEntry {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  is_error: boolean;
  duration_ms: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system_status';
  content: string;
  tool_trace?: ToolTraceEntry[];
  created_at: string;
  metrics?: {
    tool_calls: number;
    latency_ms: number;
    estimated_cost_usd: number;
  };
}

export interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  data_security_flag?: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  eta_minutes: number;
  safe_dish_count: number;
  min_safe_price: number | null;
  top_safe_dishes: {
    id: string;
    name: string;
    price: number;
    spice_level: number;
    veg_type: string;
    jain_friendly: boolean;
    rating: number;
    eta_minutes: number;
  }[];
}

export interface DishDetail {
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
  eta_minutes: number;
  safe_for_user: boolean;
  blocked_reason: string | null;
}

export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;
export const ALLERGENS = ['peanut', 'dairy', 'gluten', 'soy', 'shellfish', 'egg', 'tree_nut'] as const;
export const DIETS: { value: Diet; label: string; desc: string }[] = [
  { value: 'veg', label: 'Vegetarian', desc: 'Veg dishes only' },
  { value: 'jain', label: 'Jain', desc: 'Jain-friendly veg only' },
  { value: 'eggetarian', label: 'Eggetarian', desc: 'Veg + Egg' },
  { value: 'nonveg', label: 'Non-Veg', desc: 'All dishes allowed' },
];
