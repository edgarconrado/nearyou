// hooks/use-taste-profile.ts
//
// Perfil de gustos del usuario para el asistente. Combina los favoritos (que ya
// vive en FavoritesContext y se mantiene al día solo) con sus calificaciones
// (una consulta ligera al abrir). Sin sesión devuelve un perfil vacío.

import { useAuth } from '@/contexts/AuthContext';
import { useFavorites } from '@/hooks/use-favorites';
import { ReviewsService, type UserRating } from '@/services/reviews.service';
import { buildTasteProfile, EMPTY_TASTE, type TasteProfile } from '@/utils/taste-profile';
import { useEffect, useMemo, useState } from 'react';

export function useTasteProfile(): TasteProfile {
    const { userId, isSignedIn } = useAuth();
    const { favorites } = useFavorites();
    const [ratings, setRatings] = useState<UserRating[]>([]);

    useEffect(() => {
        if (!userId || !isSignedIn) {
            setRatings([]);
            return;
        }

        let cancelled = false;
        ReviewsService.getUserRatings(userId).then(({ data }) => {
            // Si falla, el perfil se arma solo con favoritos: no es un error visible
            if (!cancelled) setRatings(data ?? []);
        });
        return () => {
            cancelled = true;
        };
    }, [userId, isSignedIn]);

    return useMemo(() => {
        if (!isSignedIn) return EMPTY_TASTE;

        return buildTasteProfile({
            favorites: favorites
                .filter((f) => !!f.business_id)
                .map((f) => ({
                    businessId: f.business_id as string,
                    categoryId: f.business?.category_id ?? null,
                })),
            ratings: ratings
                .filter((r) => !!r.business?.id)
                .map((r) => ({
                    businessId: r.business!.id,
                    categoryId: r.business!.category_id,
                    rating: r.rating,
                })),
        });
    }, [isSignedIn, favorites, ratings]);
}
