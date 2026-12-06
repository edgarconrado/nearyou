// components/assistant/AssistantMascot.tsx
//
// Chicho, el asistente (un marcador de mapa con cara). Es una animación Lottie
// (assets/lottie/pin.json: flota, parpadea y su sombra respira).
//
// Lo que depende de la app, no de la animación, se hace aquí con Reanimated:
// al cambiar `talkKey` el pin da un saltito y se ladea, como si hablara.
//
// Para cambiar de personaje basta con pasar otro `source` (cualquier JSON de
// Lottie) o reemplazar assets/lottie/pin.json. El saltito funciona con
// cualquiera porque se aplica al contenedor.
//
// Con "reducir movimiento" activo en el sistema el pin se queda quieto.

import LottieView, { type AnimationObject } from 'lottie-react-native';
import React, { useEffect } from 'react';
import Animated, {
    Easing,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withSequence,
    withSpring,
    withTiming,
} from 'react-native-reanimated';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const DEFAULT_SOURCE = require('../../../assets/lottie/pin.json') as AnimationObject;

/** Proporción alto/ancho del lienzo de pin.json (120 × 140). */
const ASPECT = 140 / 120;

interface AssistantMascotProps {
    /** Ancho del lienzo de la animación; el pin ocupa ~2/3 de ese ancho. */
    size?: number;
    /** Cambia este valor para que el pin "hable" (salto + ladeo). */
    talkKey?: string | number;
    /** Otra animación Lottie, con el mismo formato de JSON. */
    source?: AnimationObject;
}

export const AssistantMascot: React.FC<AssistantMascotProps> = ({
    size = 84,
    talkKey,
    source = DEFAULT_SOURCE,
}) => {
    const reduceMotion = useReducedMotion();

    const hop = useSharedValue(0);
    const tilt = useSharedValue(0);

    useEffect(() => {
        if (reduceMotion || talkKey === undefined) return;

        hop.value = withSequence(
            withTiming(-size * 0.14, { duration: 140, easing: Easing.out(Easing.quad) }),
            withSpring(0, { damping: 6, stiffness: 220 })
        );
        tilt.value = withSequence(
            withTiming(-9, { duration: 90 }),
            withTiming(9, { duration: 140 }),
            withTiming(-5, { duration: 120 }),
            withSpring(0, { damping: 8, stiffness: 200 })
        );
    }, [talkKey, reduceMotion, size, hop, tilt]);

    const style = useAnimatedStyle(() => ({
        transform: [{ translateY: hop.value }, { rotate: `${tilt.value}deg` }],
    }));

    return (
        <Animated.View
            style={[{ width: size, height: size * ASPECT }, style]}
            pointerEvents="none"
        >
            <LottieView
                source={source}
                autoPlay={!reduceMotion}
                loop
                style={{ width: size, height: size * ASPECT }}
            />
        </Animated.View>
    );
};
