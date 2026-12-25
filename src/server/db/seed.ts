import fs from 'node:fs';
import path from 'node:path';
import type { DbClient } from './index.js';
import { DATA_DIR } from '../config.js';

interface RawRestaurant {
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

interface RawDish {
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

export async function seedDatabase(db: DbClient, force = false): Promise<{ restaurants: number; dishes: number }> {
  const existingR = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM restaurants');
  const existingD = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM dishes');
  const rCount = Number(existingR?.cnt ?? 0);
  const dCount = Number(existingD?.cnt ?? 0);

  if (!force && rCount >= 120 && dCount >= 3000) {
    return { restaurants: rCount, dishes: dCount };
  }

  const restaurants: RawRestaurant[] = JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, 'restaurants.json'), 'utf-8'),
  );
  const dishes: RawDish[] = JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, 'dishes.json'), 'utf-8'),
  );

  await db.transaction(async (tx) => {
    const upsertR =
      tx.dialect === 'postgres'
        ? `INSERT INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET
             name = EXCLUDED.name, city = EXCLUDED.city, cuisine = EXCLUDED.cuisine,
             description = EXCLUDED.description, lat = EXCLUDED.lat, lng = EXCLUDED.lng,
             rating = EXCLUDED.rating, open_hours = EXCLUDED.open_hours,
             is_open = EXCLUDED.is_open, price_band = EXCLUDED.price_band`
        : `INSERT OR REPLACE INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    for (const r of restaurants) {
      await tx.run(upsertR, [
        r.id,
        r.name,
        r.city,
        r.cuisine,
        r.description,
        r.lat,
        r.lng,
        r.rating,
        r.open_hours,
        r.is_open ? 1 : 0,
        r.price_band,
      ]);
    }

    const upsertD =
      tx.dialect === 'postgres'
        ? `INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens_json, price, prep_minutes, rating)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET
             restaurant_id = EXCLUDED.restaurant_id, name = EXCLUDED.name,
             veg_type = EXCLUDED.veg_type, jain_friendly = EXCLUDED.jain_friendly,
             spice_level = EXCLUDED.spice_level, allergens_json = EXCLUDED.allergens_json,
             price = EXCLUDED.price, prep_minutes = EXCLUDED.prep_minutes, rating = EXCLUDED.rating`
        : `INSERT OR REPLACE INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens_json, price, prep_minutes, rating)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    // Batch inserts for Postgres speed
    if (tx.dialect === 'postgres') {
      const chunkSize = 250;
      for (let i = 0; i < dishes.length; i += chunkSize) {
        const chunk = dishes.slice(i, i + chunkSize);
        const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
        const params: (string | number)[] = [];
        for (const d of chunk) {
          params.push(
            d.id,
            d.restaurant_id,
            d.name,
            d.veg_type,
            d.jain_friendly ? 1 : 0,
            d.spice_level,
            JSON.stringify(d.allergens ?? []),
            d.price,
            d.prep_minutes,
            d.rating,
          );
        }
        await tx.run(
          `INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens_json, price, prep_minutes, rating)
           VALUES ${placeholders}
           ON CONFLICT (id) DO UPDATE SET
             restaurant_id = EXCLUDED.restaurant_id, name = EXCLUDED.name,
             veg_type = EXCLUDED.veg_type, jain_friendly = EXCLUDED.jain_friendly,
             spice_level = EXCLUDED.spice_level, allergens_json = EXCLUDED.allergens_json,
             price = EXCLUDED.price, prep_minutes = EXCLUDED.prep_minutes, rating = EXCLUDED.rating`,
          params,
        );
      }
    } else {
      for (const d of dishes) {
        await tx.run(upsertD, [
          d.id,
          d.restaurant_id,
          d.name,
          d.veg_type,
          d.jain_friendly ? 1 : 0,
          d.spice_level,
          JSON.stringify(d.allergens ?? []),
          d.price,
          d.prep_minutes,
          d.rating,
        ]);
      }
    }
  });

  return { restaurants: restaurants.length, dishes: dishes.length };
}
