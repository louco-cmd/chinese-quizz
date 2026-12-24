import { useEffect, useRef, useState } from 'react';
import { View, Text, Animated, Easing, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';

// Petits composants animés partagés (quiz, duels, onboarding). 100% Animated → OTA-safe.

export function QuizProgressBar({ progressW }) {
  return (
    <View style={{ height: 5, backgroundColor: '#eceef3' }}>
      <Animated.View style={{ height: '100%', width: progressW, backgroundColor: COLORS.jiayou, borderTopRightRadius: 3, borderBottomRightRadius: 3 }} />
    </View>
  );
}

// ── Écrans de fin ──────────────────────────────────────────────────────────

// Enveloppe animée : entrée en fondu + léger zoom (ressort) au montage.
export function EntranceView({ children, style, delay = 0 }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: 1, friction: 7, tension: 80, delay, useNativeDriver: true }).start();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const scale = v.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] });
  return <Animated.View style={[style, { opacity: v, transform: [{ scale }] }]}>{children}</Animated.View>;
}

// Nombre qui défile de 0 → `to` au montage (effet « compteur » satisfaisant).
export function CountUp({ to, duration = 750, style, format = (n) => String(n) }) {
  const v = useRef(new Animated.Value(0)).current;
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = v.addListener(({ value }) => setN(Math.round(value)));
    Animated.timing(v, { toValue: to, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => v.removeListener(id);
  }, [to]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Text style={style}>{format(n)}</Text>;
}

// Confettis maison : N pièces colorées qui tombent du haut avec dérive + rotation,
// une seule fois au montage. 100% Animated (useNativeDriver) → OTA-safe, pas de
// dépendance. À monter en overlay (pointerEvents none) quand le score est élevé.
const CONFETTI_COLORS = ['#f7c948', '#4c6ef5', '#51cf66', '#ff6b6b', '#cc5de8', '#ff922b', '#20c997'];
export function Confetti({ count = 40, duration = 2300 }) {
  const { width, height } = useWindowDimensions();
  const pieces = useRef(
    Array.from({ length: count }).map((_, i) => ({
      key: i,
      left: Math.random() * width,
      size: 6 + Math.random() * 7,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      delay: Math.random() * 450,
      drift: (Math.random() * 2 - 1) * 70,
      spin: (Math.random() * 3 + 1) * 360 * (Math.random() < 0.5 ? -1 : 1),
      v: new Animated.Value(0),
    }))
  ).current;
  useEffect(() => {
    const anims = pieces.map((p) =>
      Animated.timing(p.v, { toValue: 1, duration, delay: p.delay, easing: Easing.in(Easing.quad), useNativeDriver: true })
    );
    Animated.parallel(anims).start();
    return () => anims.forEach((a) => a.stop());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
      {pieces.map((p) => {
        const translateY = p.v.interpolate({ inputRange: [0, 1], outputRange: [-24, height + 24] });
        const translateX = p.v.interpolate({ inputRange: [0, 1], outputRange: [0, p.drift] });
        const rotate = p.v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] });
        const opacity = p.v.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] });
        return (
          <Animated.View
            key={p.key}
            style={{ position: 'absolute', left: p.left, top: 0, width: p.size, height: p.size * 0.6, backgroundColor: p.color, borderRadius: 1.5, opacity, transform: [{ translateY }, { translateX }, { rotate }] }}
          />
        );
      })}
    </View>
  );
}

// Barre de score qui se remplit au montage.
export function ScoreBar({ ratio, color }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: ratio, duration: 900, delay: 150, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [ratio]);
  return (
    <View style={{ width: '100%', height: 10, backgroundColor: '#e7eaef', borderRadius: 999, overflow: 'hidden' }}>
      <Animated.View style={{ height: '100%', borderRadius: 999, backgroundColor: color, width: v.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
    </View>
  );
}

// Icône qui « rebondit » au montage (trophée gagné, etc.).
export function BouncyIcon({ name, size, color, delay = 120 }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.sequence([
      Animated.delay(delay),
      Animated.spring(v, { toValue: 1, friction: 3.5, tension: 140, useNativeDriver: true }),
    ]).start();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const scale = v.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1], extrapolate: 'clamp' });
  return (
    <Animated.View style={{ transform: [{ scale }], opacity: v }}>
      <Ionicons name={name} size={size} color={color} />
    </Animated.View>
  );
}
