// utils/taste-profile.ts
//
// Resume qué le gusta al usuario a partir de lo que ya hizo en la app:
//   - guardar un favorito      → señal fuerte a favor
//   - calificar 4★ o 5★        → señal a favor
//   - calificar 1★ o 2★        → señal en contra
// Todo se acumula por categoría. Es una función pura: no consulta nada.
//
// Las visitas todavía no cuentan: la pantalla "Mis visitas" usa datos de
// ejemplo y la app no escribe en la tabla `visits`.

export const FAVORITE_WEIGHT = 3;
export const GOOD_RATING_WEIGHT = 2;
export const BAD_RATING_WEIGHT = -2;

/** Puntaje mínimo en una categoría para decir que "le gusta". Un favorito basta. */
export const LIKES_THRESHOLD = 3;

export interface TasteProfile {
    /** category_id → puntaje acumulado (puede ser negativo). */
    categoryScores: ReadonlyMap<string, number>;
    /** Categoría con más puntaje, si supera el umbral. */
    topCategoryId: string | null;
    /** Negocios que el usuario ya conoce (favoritos o calificados). */
    knownBusinessIds: ReadonlySet<string>;
    /** Solo los favoritos. */
    favoriteIds: ReadonlySet<string>;
}

export interface TasteInput {
    favorites: { businessId: string; categoryId: string | null }[];
    ratings: { businessId: string; categoryId: string | null; rating: number }[];
}

export const EMPTY_TASTE: TasteProfile = {
    categoryScores: new Map(),
    topCategoryId: null,
    knownBusinessIds: new Set(),
    favoriteIds: new Set(),
};

export function buildTasteProfile({ favorites, ratings }: TasteInput): TasteProfile {
    const scores = new Map<string, number>();
    const known = new Set<string>();
    const favoriteIds = new Set<string>();

    const add = (categoryId: string | null, weight: number) => {
        if (!categoryId) return;
        scores.set(categoryId, (scores.get(categoryId) ?? 0) + weight);
    };

    for (const f of favorites) {
        known.add(f.businessId);
        favoriteIds.add(f.businessId);
        add(f.categoryId, FAVORITE_WEIGHT);
    }

    for (const r of ratings) {
        known.add(r.businessId);
        if (r.rating >= 4) add(r.categoryId, GOOD_RATING_WEIGHT);
        else if (r.rating <= 2) add(r.categoryId, BAD_RATING_WEIGHT);
        // 3★ es neutro: no dice nada claro
    }

    let topCategoryId: string | null = null;
    let best = LIKES_THRESHOLD - 1;
    for (const [id, score] of scores) {
        if (score > best) {
            best = score;
            topCategoryId = id;
        }
    }

    return { categoryScores: scores, topCategoryId, knownBusinessIds: known, favoriteIds };
}
