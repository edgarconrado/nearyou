// components/assistant/ZoneAssistant.tsx
//
// Asistente flotante de la zona: Chicho, que en un globo de diálogo va soltando
// sugerencias basadas en dónde está el usuario, la hora, lo que hay en la zona
// y lo que ya sabe de sus gustos (favoritos y calificaciones). Una de las
// sugerencias ofrece armar un plan de varias paradas.
//
// Es autónomo: carga sus propios negocios y ofertas SIN filtros, porque los de
// la pantalla cambian con la búsqueda y las categorías y las sugerencias no
// deben desaparecer cuando el usuario escribe algo.

import { elevation, hairline, palette, radius, spacing, type } from '@/constants/design';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useUserLocation } from '@/contexts/LocationContext';
import { useBusinesses } from '@/hooks/use-businesses';
import { useOffers } from '@/hooks/use-offers';
import { useTasteProfile } from '@/hooks/use-taste-profile';
import { buildSuggestions } from '@/utils/assistant-suggestions';
import type { Itinerary } from '@/utils/itinerary';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { AssistantMascot } from './AssistantMascot';
import { ItineraryModal } from './ItineraryModal';

/** Tiempo que se queda cada sugerencia antes de pasar a la siguiente. */
const ADVANCE_MS = 8000;
/**
 * Cuántas sugerencias recorre solo antes de despedirse. Con más sugerencias
 * (personales, plan, sesión, ubicación) un recorrido completo duraría casi un
 * minuto; el resto queda a un toque en "Siguiente".
 */
const AUTO_CYCLE = 3;
/** Pausa antes de que el asistente aparezca solo, para no tapar la carga inicial. */
const FIRST_OPEN_DELAY_MS = 1500;

interface ZoneAssistantProps {
    zoneId?: string;
    zoneName?: string;
    onOpenBusiness: (businessId: string, businessName: string) => void;
}

/** Sustituye los marcadores {{nombre}} de una traducción. */
function fill(template: string, params: Record<string, string>): string {
    return template.replace(/\{\{(\w+)\}\}/g, (_, key) => params[key] ?? '');
}

export const ZoneAssistant: React.FC<ZoneAssistantProps> = ({
    zoneId,
    zoneName,
    onOpenBusiness,
}) => {
    const { t } = useLanguage();
    const { location, requestPermission } = useUserLocation();
    const { isSignedIn } = useAuth();
    const taste = useTasteProfile();
    const router = useRouter();

    const { businesses, loading } = useBusinesses({ zoneId, useFull: true });
    const { offers } = useOffers({ zoneId, withBusiness: true });

    const suggestions = useMemo(
        () =>
            zoneId
                ? buildSuggestions({ businesses, offers, userLocation: location, taste, isSignedIn })
                : [],
        [zoneId, businesses, offers, location, taste, isSignedIn]
    );

    const [open, setOpen] = useState(false);
    const [index, setIndex] = useState(0);
    // Se guarda el plan al abrirlo: si llega la ubicación con la hoja abierta,
    // la lista no debe cambiar bajo los pies del usuario.
    const [plan, setPlan] = useState<Itinerary | null>(null);

    // Para abrirse solo una vez por zona y no cada vez que llegan datos nuevos
    const autoOpenedFor = useRef<string | undefined>(undefined);

    // Al cambiar de zona se empieza de cero
    useEffect(() => {
        setOpen(false);
        setIndex(0);
    }, [zoneId]);

    // Si la lista se acorta (p. ej. llega la ubicación y cambian las sugerencias)
    const safeIndex = Math.min(index, Math.max(suggestions.length - 1, 0));
    const current = suggestions[safeIndex];

    // Aparece solo, una vez por zona, cuando ya hay algo que decir
    useEffect(() => {
        if (loading || !zoneId || suggestions.length === 0) return;
        if (autoOpenedFor.current === zoneId) return;

        const timer = setTimeout(() => {
            autoOpenedFor.current = zoneId;
            setIndex(0);
            setOpen(true);
        }, FIRST_OPEN_DELAY_MS);

        return () => clearTimeout(timer);
    }, [loading, zoneId, suggestions.length]);

    // Pasa sola a la siguiente sugerencia; tras la última, se despide
    useEffect(() => {
        if (!open || suggestions.length === 0) return;

        const isLast = safeIndex >= Math.min(suggestions.length, AUTO_CYCLE) - 1;
        const timer = setTimeout(() => {
            if (isLast) setOpen(false);
            else setIndex(safeIndex + 1);
        }, ADVANCE_MS);

        return () => clearTimeout(timer);
    }, [open, safeIndex, suggestions.length]);

    const toggle = useCallback(() => {
        Haptics.selectionAsync().catch(() => { });
        setOpen((wasOpen) => {
            // Al reabrir tras terminar el recorrido, se empieza de nuevo
            if (!wasOpen) setIndex(0);
            return !wasOpen;
        });
    }, []);

    const next = useCallback(() => {
        Haptics.selectionAsync().catch(() => { });
        setIndex((i) => (suggestions.length > 0 ? (i + 1) % suggestions.length : 0));
    }, [suggestions.length]);

    const handleBubblePress = useCallback(() => {
        if (!current) return;

        switch (current.kind) {
            case 'enableLocation':
                requestPermission().catch(() => { });
                break;
            case 'signIn':
                router.push('/(auth)/sign-in');
                break;
            case 'plan':
                if (current.itinerary) {
                    setPlan(current.itinerary);
                    setOpen(false); // la hoja toma el relevo; el globo no debe seguir contando
                }
                break;
            default:
                if (current.businessId && current.businessName) {
                    onOpenBusiness(current.businessId, current.businessName);
                }
        }
    }, [current, onOpenBusiness, requestPermission, router]);

    // Nada que decir (cargando, sin zona o zona vacía): ni siquiera se muestra el pin
    if (loading || !current) return null;

    const text = fill(t(`assistant.${current.textKey}`), {
        zone: zoneName ?? '',
        ...current.params,
    });

    const ACTION_KEY: Partial<Record<typeof current.kind, string>> = {
        enableLocation: 'allow',
        signIn: 'signInAction',
        plan: 'viewPlan',
    };
    const actionHint = t(`assistant.${ACTION_KEY[current.kind] ?? 'viewPlace'}`);

    return (
        <View style={styles.root} pointerEvents="box-none">
            {open && (
                <Animated.View
                    entering={FadeInDown.springify().damping(14)}
                    exiting={FadeOutDown.duration(160)}
                    style={styles.bubble}
                >
                    <View style={styles.bubbleHeader}>
                        <Text style={styles.name}>{t('assistant.name')}</Text>
                        <Pressable
                            onPress={toggle}
                            hitSlop={12}
                            accessibilityRole="button"
                            accessibilityLabel={t('assistant.close')}
                        >
                            <Ionicons name="close" size={18} color={palette.muted} />
                        </Pressable>
                    </View>

                    <Pressable
                        onPress={handleBubblePress}
                        accessibilityRole="button"
                        accessibilityHint={actionHint}
                    >
                        {/* key = id: al cambiar de sugerencia el texto entra con fundido */}
                        <Animated.Text key={current.id} entering={FadeIn.duration(260)} style={styles.message}>
                            {text}
                        </Animated.Text>
                        <Text style={styles.action}>{actionHint}</Text>
                    </Pressable>

                    {suggestions.length > 1 && (
                        <View style={styles.footer}>
                            <View style={styles.dots}>
                                {suggestions.map((s, i) => (
                                    <View
                                        key={s.id}
                                        style={[styles.dot, i === safeIndex && styles.dotActive]}
                                    />
                                ))}
                            </View>
                            <Pressable
                                onPress={next}
                                hitSlop={8}
                                style={styles.nextButton}
                                accessibilityRole="button"
                                accessibilityLabel={t('assistant.next')}
                            >
                                <Text style={styles.nextText}>{t('assistant.next')}</Text>
                                <Ionicons name="arrow-forward" size={14} color={palette.ink} />
                            </Pressable>
                        </View>
                    )}

                    {/* Colita del globo, apuntando al pin */}
                    <View style={styles.tail} />
                </Animated.View>
            )}

            <Pressable
                onPress={toggle}
                accessibilityRole="button"
                accessibilityLabel={open ? t('assistant.close') : t('assistant.open')}
                style={styles.mascotButton}
            >
                <AssistantMascot size={84} talkKey={open ? current.id : undefined} />
            </Pressable>

            <ItineraryModal
                visible={plan !== null}
                itinerary={plan}
                zoneName={zoneName}
                onClose={() => setPlan(null)}
                onOpenBusiness={onOpenBusiness}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    root: {
        position: 'absolute',
        right: spacing.lg,
        bottom: spacing.lg,
        alignItems: 'flex-end',
    },
    mascotButton: {
        padding: spacing.xs,
    },
    bubble: {
        width: 270,
        marginBottom: spacing.md,
        marginRight: spacing.xs,
        padding: spacing.lg,
        borderRadius: radius.lg,
        backgroundColor: palette.white,
        borderWidth: hairline,
        borderColor: palette.border,
        ...elevation.float,
    },
    bubbleHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: spacing.xs,
    },
    name: {
        ...type.captionStrong,
        color: palette.accent,
        textTransform: 'uppercase',
        letterSpacing: 0.6,
    },
    message: {
        ...type.body,
    },
    action: {
        ...type.smallStrong,
        marginTop: spacing.sm,
        textDecorationLine: 'underline',
    },
    footer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: spacing.md,
        paddingTop: spacing.md,
        borderTopWidth: hairline,
        borderTopColor: palette.borderSoft,
    },
    dots: {
        flexDirection: 'row',
        gap: 5,
    },
    dot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: palette.border,
    },
    dotActive: {
        backgroundColor: palette.accent,
    },
    nextButton: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    nextText: {
        ...type.smallStrong,
    },
    tail: {
        position: 'absolute',
        bottom: -7,
        right: 35,
        width: 14,
        height: 14,
        backgroundColor: palette.white,
        borderRightWidth: hairline,
        borderBottomWidth: hairline,
        borderColor: palette.border,
        transform: [{ rotate: '45deg' }],
    },
});
