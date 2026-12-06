// utils/itinerary.ts
//
// Arma un plan de 2–3 paradas para la zona, sin IA: elige una plantilla según
// la hora (mañana, mediodía, tarde) y para cada paso toma el negocio más
// conveniente respecto a la parada anterior — cerca, bien valorado y, si
// aplica, de una categoría que le gusta al usuario.
//
// Función pura y sin textos: devuelve datos; la pantalla los traduce.

import type { BusinessFull } from '@/services/businesses.service';
import type { TasteProfile } from '@/utils/taste-profile';
import { calculateDistance, type Coordinates } from '@/utils/distance.utils';

export type StopKind = 'breakfast' | 'sight' | 'meal' | 'dinner' | 'shop';

export interface ItineraryStop {
    kind: StopKind;
    business: BusinessFull & { id: string; name: string; latitude: number; longitude: number };
    /** Distancia desde la parada anterior (o desde el usuario, en la primera). */
    legKm?: number;
}

export interface Itinerary {
    stops: ItineraryStop[];
    totalKm: number;
    /** Estimación: tiempo en cada sitio + traslados. */
    minutes: number;
    /** true si la primera distancia se mide desde la ubicación del usuario. */
    startsFromUser: boolean;
    mode: 'walking' | 'driving';
}

/** Categorías (slug) que sirven para cada tipo de parada. */
const CATEGORIES: Record<StopKind, string[]> = {
    breakfast: ['restaurante'],
    meal: ['restaurante'],
    dinner: ['restaurante'],
    sight: ['atraccion'],
    shop: ['tienda', 'comercio'],
};

const TEMPLATES = {
    morning: ['breakfast', 'sight', 'meal'],
    noon: ['sight', 'meal', 'shop'],
    evening: ['sight', 'dinner'],
} as const satisfies Record<string, readonly StopKind[]>;

function templateForHour(hour: number): readonly StopKind[] {
    if (hour >= 11 && hour < 16) return TEMPLATES.noon;
    if (hour >= 16 && hour < 22) return TEMPLATES.evening;
    // Mañana, y también de madrugada/noche: se arma "para mañana"
    return TEMPLATES.morning;
}

/** Más allá de esto el usuario está lejos de la zona y no se parte desde él. */
const NEAR_ZONE_KM = 30;
const MINUTES_PER_STOP = 45;
/** Hasta aquí un traslado se hace a pie; más allá, en coche. */
const WALKING_MAX_KM = 2;

type Placeable = ItineraryStop['business'];

function isPlaceable(b: BusinessFull): b is Placeable {
    return !!b.id && !!b.name && !!b.latitude && !!b.longitude && b.is_active !== false;
}

function legMinutes(km: number): number {
    return km <= WALKING_MAX_KM ? km * 12 : km * 3 + 5;
}

interface BuildArgs {
    businesses: BusinessFull[];
    userLocation: Coordinates | null;
    taste?: TasteProfile;
    now?: Date;
}

export function buildItinerary({
    businesses,
    userLocation,
    taste,
    now = new Date(),
}: BuildArgs): Itinerary | null {
    const pool = businesses.filter(isPlaceable);
    if (pool.length < 2) return null;

    const hour = now.getHours();
    const template = templateForHour(hour);
    // De noche los negocios están cerrados: no tiene sentido penalizarlos
    const checkOpen = hour >= 6 && hour < 22;

    // Partir desde el usuario solo si de verdad está en la zona
    const nearest = userLocation
        ? Math.min(...pool.map((b) => calculateDistance(userLocation, b)))
        : Infinity;
    const startsFromUser = !!userLocation && nearest <= NEAR_ZONE_KM;

    let cursor: Coordinates | null = startsFromUser ? userLocation : null;
    const used = new Set<string>();
    const stops: ItineraryStop[] = [];

    template.forEach((kind, slot) => {
        const wanted = CATEGORIES[kind];
        const options = pool.filter(
            (b) => !used.has(b.id) && !!b.category_slug && wanted.includes(b.category_slug)
        );
        if (options.length === 0) return;

        // Menor puntaje = mejor. Se mide en "km equivalentes".
        const score = (b: Placeable): number => {
            const distance = cursor ? calculateDistance(cursor, b) : 0;
            const rating = (b.average_rating ?? 0) * 0.3;
            // Solo la primera parada ocurre "ahora"; las siguientes serán más tarde
            const closedNow = checkOpen && slot === 0 && b.is_open === false ? 3 : 0;
            const liked =
                b.category_id && (taste?.categoryScores.get(b.category_id) ?? 0) > 0 ? 0.3 : 0;
            return distance - rating + closedNow - liked;
        };

        const best = options.reduce((a, b) => (score(b) < score(a) ? b : a));
        used.add(best.id);

        stops.push({
            kind,
            business: best,
            legKm: cursor ? calculateDistance(cursor, best) : undefined,
        });
        cursor = { latitude: best.latitude, longitude: best.longitude };
    });

    // Un "plan" de una sola parada no es un plan
    if (stops.length < 2) return null;

    const legs = stops.map((s) => s.legKm).filter((km): km is number => km !== undefined);
    const totalKm = legs.reduce((sum, km) => sum + km, 0);
    const minutes = Math.round(
        stops.length * MINUTES_PER_STOP + legs.reduce((sum, km) => sum + legMinutes(km), 0)
    );

    return {
        stops,
        totalKm,
        minutes,
        startsFromUser,
        mode: legs.every((km) => km <= WALKING_MAX_KM) ? 'walking' : 'driving',
    };
}

/** Horas redondeadas a medias ("2", "2.5"), para mostrar en el texto. */
export function formatHours(minutes: number): string {
    return String(Math.max(0.5, Math.round(minutes / 30) / 2));
}
