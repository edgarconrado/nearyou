// utils/assistant-suggestions.ts
//
// Genera las sugerencias del asistente a partir de lo que ya tiene la app:
// negocios de la zona, ofertas vigentes, ubicación del usuario y hora del día.
// Es una función pura y sin textos: devuelve la clave de traducción y los
// parámetros, y el componente decide cómo mostrarlos en el idioma activo.

import type { BusinessFull } from '@/services/businesses.service';
import type { OfferWithBusiness } from '@/services/offers.service';
import {
    calculateDistance,
    formatDistance,
    type Coordinates,
} from '@/utils/distance.utils';

export type SuggestionKind =
    | 'nearest'
    | 'meal'
    | 'offer'
    | 'openNow'
    | 'attraction'
    | 'topRated'
    | 'enableLocation';

export interface Suggestion {
    /** Estable entre renders: se usa como key para animar el cambio de texto. */
    id: string;
    kind: SuggestionKind;
    /** Clave dentro de `assistant.*` en las traducciones. */
    textKey: string;
    /** Valores para los marcadores {{nombre}} del texto traducido. */
    params: Record<string, string>;
    businessId?: string;
    businessName?: string;
}

/**
 * Si el negocio más cercano está a más de esto, el usuario no está en la zona
 * (la está mirando desde lejos): decir "a 300 km de ti" sería ruido, así que
 * se omiten las sugerencias basadas en cercanía.
 */
const NEAR_ZONE_KM = 30;

/** Máximo de sugerencias de negocios; "activa tu ubicación" va aparte. */
const MAX_SUGGESTIONS = 4;

type Candidate = BusinessFull & { id: string; name: string; distanceKm?: number };

function hasCoords(b: BusinessFull): b is BusinessFull & { latitude: number; longitude: number } {
    // 0,0 es el valor "sin definir" que usa el resto de la app
    return !!b.latitude && !!b.longitude;
}

function mealKeyForHour(hour: number): { key: string; category: string } {
    if (hour >= 6 && hour < 11) return { key: 'mealMorning', category: 'restaurante' };
    if (hour >= 11 && hour < 16) return { key: 'mealNoon', category: 'restaurante' };
    if (hour >= 16 && hour < 22) return { key: 'mealEvening', category: 'restaurante' };
    return { key: 'lateNight', category: 'hotel' };
}

function offerLabel(offer: OfferWithBusiness): string {
    if (offer.discount_text) return offer.discount_text;
    if (offer.discount_percentage) return `${offer.discount_percentage}%`;
    return offer.title;
}

interface BuildArgs {
    businesses: BusinessFull[];
    offers: OfferWithBusiness[];
    userLocation: Coordinates | null;
    now?: Date;
}

export function buildSuggestions({
    businesses,
    offers,
    userLocation,
    now = new Date(),
}: BuildArgs): Suggestion[] {
    const active = businesses.filter(
        (b): b is BusinessFull & { id: string; name: string } =>
            !!b.id && !!b.name && b.is_active !== false
    );
    if (active.length === 0) return [];

    // Distancia al usuario, solo para los negocios con coordenadas
    const candidates: Candidate[] = active.map((b) => ({
        ...b,
        distanceKm:
            userLocation && hasCoords(b)
                ? calculateDistance(userLocation, { latitude: b.latitude, longitude: b.longitude })
                : undefined,
    }));

    const byDistance = candidates
        .filter((c) => c.distanceKm !== undefined)
        .sort((a, b) => a.distanceKm! - b.distanceKm!);

    const userIsInZone = byDistance.length > 0 && byDistance[0].distanceKm! <= NEAR_ZONE_KM;

    // Orden de preferencia: cercanía si el usuario está en la zona; si no, mejor valorados
    const ranked = userIsInZone
        ? byDistance
        : [...candidates].sort(
            (a, b) =>
                (b.average_rating ?? 0) - (a.average_rating ?? 0) ||
                (b.total_reviews ?? 0) - (a.total_reviews ?? 0)
        );

    const used = new Set<string>();
    /** Primer candidato que cumpla y que no se haya mencionado ya. */
    const pick = (predicate: (c: Candidate) => boolean): Candidate | undefined => {
        const found = ranked.find((c) => !used.has(c.id) && predicate(c));
        if (found) used.add(found.id);
        return found;
    };

    const out: Suggestion[] = [];
    const push = (
        kind: SuggestionKind,
        textKey: string,
        biz: Candidate,
        params: Record<string, string> = {}
    ) =>
        out.push({
            id: `${kind}:${biz.id}`,
            kind,
            textKey,
            params: { name: biz.name, ...params },
            businessId: biz.id,
            businessName: biz.name,
        });

    // 1. Lo más cercano (solo si de verdad está cerca)
    if (userIsInZone) {
        const c = pick(() => true);
        if (c) push('nearest', 'nearest', c, { distance: formatDistance(c.distanceKm!) });
    }

    // 2. Según la hora: comer, o dormir si ya es tarde
    const meal = mealKeyForHour(now.getHours());
    const mealPick = pick((c) => c.category_slug === meal.category && c.is_open !== false);
    if (mealPick) push('meal', meal.key, mealPick);

    // 3. Una oferta vigente. Puede repetir negocio: "lo más cerca" y "tiene 2x1" son datos distintos
    const offer = offers.find((o) => o.business?.id && o.business.name);
    if (offer?.business) {
        const biz = ranked.find((c) => c.id === offer.business!.id);
        if (biz) {
            used.add(biz.id);
            push('offer', 'offer', biz, { offer: offerLabel(offer) });
        }
    }

    // 4. Algo abierto ahora mismo
    const open = pick((c) => c.is_open === true);
    if (open) push('openNow', 'openNow', open);

    // 5. Para pasear
    const sight = pick((c) => c.category_slug === 'atraccion');
    if (sight) push('attraction', 'attraction', sight);

    // 6. Lo que mejor valoran otros visitantes
    const top = pick((c) => (c.average_rating ?? 0) >= 4 && (c.total_reviews ?? 0) > 0);
    if (top) {
        push('topRated', 'topRated', top, {
            rating: (top.average_rating ?? 0).toFixed(1),
            count: String(top.total_reviews ?? 0),
        });
    }

    const result = out.slice(0, MAX_SUGGESTIONS);

    // Sin ubicación el asistente es mucho menos útil: se lo decimos al final
    if (!userLocation) {
        result.push({
            id: 'enableLocation',
            kind: 'enableLocation',
            textKey: 'enableLocation',
            params: {},
        });
    }

    return result;
}
