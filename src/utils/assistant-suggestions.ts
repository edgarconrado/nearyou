// utils/assistant-suggestions.ts
//
// Genera las sugerencias del asistente a partir de lo que ya tiene la app:
// negocios de la zona, ofertas vigentes, ubicación del usuario, hora del día
// y los gustos del usuario (favoritos y calificaciones).
// Es una función pura y sin textos: devuelve la clave de traducción y los
// parámetros, y el componente decide cómo mostrarlos en el idioma activo.

import type { BusinessFull } from '@/services/businesses.service';
import type { OfferWithBusiness } from '@/services/offers.service';
import {
    calculateDistance,
    formatDistance,
    type Coordinates,
} from '@/utils/distance.utils';
import { buildItinerary, formatHours, type Itinerary } from '@/utils/itinerary';
import { EMPTY_TASTE, type TasteProfile } from '@/utils/taste-profile';

export type SuggestionKind =
    | 'favoriteOpen'
    | 'nearest'
    | 'plan'
    | 'forYou'
    | 'meal'
    | 'offer'
    | 'openNow'
    | 'attraction'
    | 'topRated'
    | 'signIn'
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
    /** Solo en `plan`: el plan que se abre al tocar la sugerencia. */
    itinerary?: Itinerary;
}

/**
 * Si el negocio más cercano está a más de esto, el usuario no está en la zona
 * (la está mirando desde lejos): decir "a 300 km de ti" sería ruido, así que
 * se omiten las sugerencias basadas en cercanía.
 */
const NEAR_ZONE_KM = 30;

/** Máximo de sugerencias de negocios; "inicia sesión" y "activa tu ubicación" van aparte. */
const MAX_SUGGESTIONS = 5;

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
    /** Gustos del usuario; sin sesión, vacío. */
    taste?: TasteProfile;
    isSignedIn?: boolean;
    now?: Date;
}

export function buildSuggestions({
    businesses,
    offers,
    userLocation,
    taste = EMPTY_TASTE,
    isSignedIn = false,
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

    // Se eligen primero los que "reclaman" un negocio concreto (más cercano,
    // favorito abierto) para que ninguno diga algo falso por haber sido
    // consumido por otro. El orden en pantalla se arma después.
    const nearestPick = userIsInZone ? pick(() => true) : undefined;
    const favoritePick = pick((c) => taste.favoriteIds.has(c.id) && c.is_open === true);

    // Una categoría que le gusta, con un negocio que todavía no conoce
    const forYouPick = taste.topCategoryId
        ? pick(
            (c) =>
                c.category_id === taste.topCategoryId &&
                !taste.knownBusinessIds.has(c.id) &&
                c.is_open !== false
        )
        : undefined;

    // 1. Su favorito, abierto ahora: lo más personal que podemos decir
    if (favoritePick) push('favoriteOpen', 'favoriteOpen', favoritePick);

    // 2. Lo más cercano (solo si de verdad está cerca)
    if (nearestPick) {
        push(
            'nearest',
            taste.favoriteIds.has(nearestPick.id) ? 'nearestFavorite' : 'nearest',
            nearestPick,
            { distance: formatDistance(nearestPick.distanceKm!) }
        );
    }

    // 3. Un plan armado. Va pronto: es lo que más vale la pena descubrir
    const itinerary = buildItinerary({ businesses, userLocation, taste, now });
    if (itinerary) {
        out.push({
            id: 'plan',
            kind: 'plan',
            textKey: 'plan',
            params: {
                count: String(itinerary.stops.length),
                hours: formatHours(itinerary.minutes),
            },
            itinerary,
        });
    }

    // 4. Algo en su categoría preferida
    if (forYouPick) {
        push('forYou', 'forYou', forYouPick, { category: forYouPick.category_name ?? '' });
    }

    // 5. Según la hora: comer, o dormir si ya es tarde
    const meal = mealKeyForHour(now.getHours());
    const mealPick = pick((c) => c.category_slug === meal.category && c.is_open !== false);
    if (mealPick) push('meal', meal.key, mealPick);

    // 6. Una oferta vigente; si es de un favorito, esa primero.
    //    Puede repetir negocio: "lo más cerca" y "tiene 2x1" son datos distintos
    const withBusiness = offers.filter((o) => o.business?.id && o.business.name);
    const offer =
        withBusiness.find((o) => taste.favoriteIds.has(o.business!.id)) ?? withBusiness[0];
    if (offer?.business) {
        const biz = ranked.find((c) => c.id === offer.business!.id);
        if (biz) {
            used.add(biz.id);
            push(
                'offer',
                taste.favoriteIds.has(biz.id) ? 'offerFavorite' : 'offer',
                biz,
                { offer: offerLabel(offer) }
            );
        }
    }

    // 7. Algo abierto ahora mismo
    const open = pick((c) => c.is_open === true);
    if (open) push('openNow', 'openNow', open);

    // 8. Para pasear
    const sight = pick((c) => c.category_slug === 'atraccion');
    if (sight) push('attraction', 'attraction', sight);

    // 9. Lo que mejor valoran otros visitantes
    const top = pick((c) => (c.average_rating ?? 0) >= 4 && (c.total_reviews ?? 0) > 0);
    if (top) {
        push('topRated', 'topRated', top, {
            rating: (top.average_rating ?? 0).toFixed(1),
            count: String(top.total_reviews ?? 0),
        });
    }

    const result = out.slice(0, MAX_SUGGESTIONS);

    // Sin cuenta no puede aprender de ti: se lo decimos, sin insistir
    if (!isSignedIn) {
        result.push({ id: 'signIn', kind: 'signIn', textKey: 'signIn', params: {} });
    }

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
