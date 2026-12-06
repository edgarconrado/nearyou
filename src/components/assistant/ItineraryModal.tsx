// components/assistant/ItineraryModal.tsx
//
// Hoja con el plan que arma Chicho: paradas numeradas con su distancia, estado
// (abierto/cerrado) y un botón que abre toda la ruta en el mapa.

import { hairline, palette, radius, spacing, type } from '@/constants/design';
import { useLanguage } from '@/contexts/LanguageContext';
import { openRoute } from '@/utils/directions.utils';
import { formatDistance } from '@/utils/distance.utils';
import { formatHours, type Itinerary, type StopKind } from '@/utils/itinerary';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

interface ItineraryModalProps {
    visible: boolean;
    itinerary: Itinerary | null;
    zoneName?: string;
    onClose: () => void;
    onOpenBusiness: (businessId: string, businessName: string) => void;
}

const KIND_KEY: Record<StopKind, string> = {
    breakfast: 'stopBreakfast',
    sight: 'stopSight',
    meal: 'stopMeal',
    dinner: 'stopDinner',
    shop: 'stopShop',
};

function fill(template: string, params: Record<string, string>): string {
    return template.replace(/\{\{(\w+)\}\}/g, (_, key) => params[key] ?? '');
}

export const ItineraryModal: React.FC<ItineraryModalProps> = ({
    visible,
    itinerary,
    zoneName,
    onClose,
    onOpenBusiness,
}) => {
    const { t } = useLanguage();

    const handleOpenRoute = () => {
        if (!itinerary) return;
        Haptics.selectionAsync().catch(() => { });
        openRoute(
            itinerary.stops.map((s) => ({
                latitude: s.business.latitude,
                longitude: s.business.longitude,
            })),
            itinerary.mode
        );
    };

    const handleOpenBusiness = (id: string, name: string) => {
        // Se cierra la hoja antes de navegar: en iOS navegar con un modal abierto falla
        onClose();
        onOpenBusiness(id, name);
    };

    return (
        <Modal
            visible={visible}
            animationType="slide"
            presentationStyle="pageSheet"
            onRequestClose={onClose}
        >
            <SafeAreaView style={styles.container} edges={['bottom']}>
                <View style={styles.header}>
                    <View style={styles.headerText}>
                        <Text style={styles.title}>
                            {fill(t('assistant.planTitle'), { zone: zoneName ?? '' })}
                        </Text>
                        {itinerary && (
                            <Text style={styles.summary}>
                                {fill(t('assistant.planSummary'), {
                                    count: String(itinerary.stops.length),
                                    hours: formatHours(itinerary.minutes),
                                    distance: formatDistance(itinerary.totalKm),
                                })}
                            </Text>
                        )}
                    </View>
                    <Pressable
                        onPress={onClose}
                        hitSlop={12}
                        accessibilityRole="button"
                        accessibilityLabel={t('assistant.closePlan')}
                    >
                        <Ionicons name="close" size={24} color={palette.ink} />
                    </Pressable>
                </View>

                <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
                    {itinerary?.stops.map((stop, i) => {
                        const isLast = i === itinerary.stops.length - 1;
                        const { business } = stop;

                        // Distancia desde el usuario (1ª parada) o desde la parada anterior
                        let leg: string | null = null;
                        if (stop.legKm !== undefined) {
                            const key = i === 0 ? 'fromYou' : 'fromPrev';
                            leg = fill(t(`assistant.${key}`), { distance: formatDistance(stop.legKm) });
                        }

                        return (
                            <Pressable
                                key={business.id}
                                style={styles.row}
                                onPress={() => handleOpenBusiness(business.id, business.name)}
                                accessibilityRole="button"
                            >
                                <View style={styles.rail}>
                                    <View style={styles.badge}>
                                        <Text style={styles.badgeText}>{i + 1}</Text>
                                    </View>
                                    {!isLast && <View style={styles.line} />}
                                </View>

                                <View style={styles.rowBody}>
                                    <Text style={styles.kind}>{t(`assistant.${KIND_KEY[stop.kind]}`)}</Text>
                                    <Text style={styles.name}>{business.name}</Text>
                                    <View style={styles.meta}>
                                        {business.category_name ? (
                                            <Text style={styles.metaText}>{business.category_name}</Text>
                                        ) : null}
                                        {leg && <Text style={styles.metaText}>{leg}</Text>}
                                        {business.is_open !== null && (
                                            <Text
                                                style={[
                                                    styles.metaText,
                                                    styles.status,
                                                    { color: business.is_open ? palette.success : palette.danger },
                                                ]}
                                            >
                                                {business.is_open ? t('assistant.stopOpen') : t('assistant.stopClosed')}
                                            </Text>
                                        )}
                                    </View>
                                </View>

                                <Ionicons name="chevron-forward" size={18} color={palette.faint} />
                            </Pressable>
                        );
                    })}

                    <Text style={styles.note}>{t('assistant.planNote')}</Text>
                </ScrollView>

                <View style={styles.footer}>
                    <Pressable
                        onPress={handleOpenRoute}
                        style={styles.routeButton}
                        accessibilityRole="button"
                    >
                        <Ionicons name="navigate" size={18} color={palette.white} />
                        <Text style={styles.routeText}>{t('assistant.openRoute')}</Text>
                    </Pressable>
                </View>
            </SafeAreaView>
        </Modal>
    );
};

const BADGE = 28;

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: palette.white,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        padding: spacing.lg,
        borderBottomWidth: hairline,
        borderBottomColor: palette.border,
        gap: spacing.md,
    },
    headerText: {
        flex: 1,
    },
    title: {
        ...type.heading,
    },
    summary: {
        ...type.small,
        marginTop: spacing.xs,
    },
    list: {
        padding: spacing.lg,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: spacing.md,
    },
    rail: {
        alignItems: 'center',
        alignSelf: 'stretch',
    },
    badge: {
        width: BADGE,
        height: BADGE,
        borderRadius: BADGE / 2,
        backgroundColor: palette.ink,
        alignItems: 'center',
        justifyContent: 'center',
    },
    badgeText: {
        ...type.captionStrong,
        color: palette.white,
    },
    line: {
        flex: 1,
        width: 2,
        minHeight: spacing.xl,
        marginVertical: spacing.xs,
        backgroundColor: palette.border,
    },
    rowBody: {
        flex: 1,
        paddingBottom: spacing.xl,
    },
    kind: {
        ...type.captionStrong,
        color: palette.accent,
        textTransform: 'uppercase',
        letterSpacing: 0.6,
    },
    name: {
        ...type.subheading,
        marginTop: 2,
    },
    meta: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        columnGap: spacing.sm,
        marginTop: spacing.xs,
    },
    metaText: {
        ...type.small,
    },
    status: {
        fontWeight: '600',
    },
    note: {
        ...type.caption,
        textAlign: 'center',
        marginTop: spacing.sm,
    },
    footer: {
        padding: spacing.lg,
        borderTopWidth: hairline,
        borderTopColor: palette.border,
    },
    routeButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: spacing.sm,
        paddingVertical: 14,
        borderRadius: radius.md,
        backgroundColor: palette.accent,
    },
    routeText: {
        ...type.bodyStrong,
        color: palette.white,
    },
});
