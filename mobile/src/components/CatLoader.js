import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import AppLogo from './AppLogo';

// Respiration lente (1 → 1,07 → 1), partagée avec l'écran d'ouverture.
export function useBreath() {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const half = { duration: 1000, easing: Easing.inOut(Easing.sin), useNativeDriver: true };
    // La séquence relance la boucle côté JS : une boucle sur un seul timing s'arrête
    // après un tour sur le web.
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(t, { toValue: 1, ...half }),
      Animated.timing(t, { toValue: 0, ...half }),
    ]));
    loop.start();
    return () => loop.stop();
  }, []);
  return t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] });
}

// Loader de l'app : la tête du chat qui respire doucement.
export default function CatLoader({ size = 120 }) {
  const breath = useBreath();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading" pointerEvents="none" style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ transform: [{ scale: breath }] }}><AppLogo size={size * 0.56} /></Animated.View>
    </View>
  );
}
