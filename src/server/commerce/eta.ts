/**
 * Delivery ETA calculation:
 *   ETA = prep_minutes + travel_minutes
 * where travel_minutes is derived from Haversine distance between the user's lat/lng
 * and the restaurant's lat/lng assuming ~22 km/h urban delivery speed + 4 min dispatch buffer.
 */

const EARTH_RADIUS_KM = 6371;
const AVG_SPEED_KM_PER_MIN = 22 / 60; // ~22 km/h city scooter speed
const DISPATCH_BUFFER_MIN = 4;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function calculateTravelMinutes(
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number,
): { distance_km: number; travel_minutes: number } {
  const rawKm = haversineKm(userLat, userLng, restLat, restLng);
  // Road factor ~1.25x straight-line distance in Indian metros
  const roadKm = Math.max(0.4, Math.min(rawKm * 1.25, 35));
  const travel = Math.max(5, Math.round(roadKm / AVG_SPEED_KM_PER_MIN + DISPATCH_BUFFER_MIN));
  return {
    distance_km: Math.round(roadKm * 10) / 10,
    travel_minutes: travel,
  };
}

export function calculateEta(
  prepMinutes: number,
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number,
): { distance_km: number; travel_minutes: number; eta_minutes: number } {
  const { distance_km, travel_minutes } = calculateTravelMinutes(userLat, userLng, restLat, restLng);
  return {
    distance_km,
    travel_minutes,
    eta_minutes: Math.max(10, Math.round(prepMinutes) + travel_minutes),
  };
}
