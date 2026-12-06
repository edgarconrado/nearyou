// components/profile/MenuRow.tsx
import { hairline, palette, radius, spacing, tones, type, type ToneName } from '@/constants/design';
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

type Props = {
    icon: React.ComponentProps<typeof Ionicons>['name'];
    label: string;
    /** Texto gris a la derecha: un conteo, un estado, el idioma actual. */
    value?: string | number;
    onPress: () => void;
    /** Rojo, para acciones destructivas. */
    destructive?: boolean;
    /** Última fila de un grupo: sin línea inferior. */
    last?: boolean;
    /** Color del cuadrito del icono. Si se omite se deduce del icono. */
    tone?: ToneName;
};

const ICON_TONES: Array<[string, ToneName]> = [
    ['heart', 'brand'],
    ['star', 'sun'],
    ['location', 'teal'],
    ['lock', 'indigo'],
    ['language', 'fuchsia'],
    ['help', 'orchid'],
    ['information', 'indigo'],
    ['notifications', 'sun'],
    ['log-out', 'fuchsia'],
];

function toneForIcon(icon: string): ToneName {
    return ICON_TONES.find(([key]) => icon.startsWith(key))?.[1] ?? 'teal';
}

/**
 * Fila de menú: icono dentro de un cuadrito de color suave, etiqueta,
 * chevron, y una hairline como separador.
 */
export function MenuRow({
    icon,
    label,
    value,
    onPress,
    destructive = false,
    last = false,
    tone,
}: Props) {
    const colors = destructive
        ? { solid: palette.danger, soft: '#FDE8E3' }
        : tones[tone ?? toneForIcon(icon)];

    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={({ pressed }) => [
                styles.row,
                !last && styles.divider,
                pressed && styles.pressed,
            ]}
        >
            <View style={[styles.iconBox, { backgroundColor: colors.soft }]}>
                <Ionicons name={icon} size={20} color={colors.solid} />
            </View>

            <Text style={[styles.label, destructive && styles.destructive]} numberOfLines={1}>
                {label}
            </Text>

            {value !== undefined && value !== '' && (
                <Text style={styles.value} numberOfLines={1}>
                    {value}
                </Text>
            )}

            <Ionicons name="chevron-forward" size={18} color={palette.faint} />
        </Pressable>
    );
}

const styles = StyleSheet.create({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.lg,
        paddingVertical: spacing.md,
    },
    divider: {
        borderBottomWidth: hairline,
        borderBottomColor: palette.borderSoft,
    },
    pressed: {
        opacity: 0.55,
    },
    iconBox: {
        width: 36,
        height: 36,
        borderRadius: radius.md,
        alignItems: 'center',
        justifyContent: 'center',
    },
    label: {
        ...type.body,
        flex: 1,
    },
    destructive: {
        color: palette.danger,
    },
    value: {
        ...type.small,
    },
});