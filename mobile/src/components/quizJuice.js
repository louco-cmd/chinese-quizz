import { useEffect, useRef, useState } from 'react';
import { View, Text, Animated, Easing } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';

// « Juice » partagé quiz + duel. 100% Animated JS → OTA-safe (aucun module natif).
// Un hook qui expose les valeurs animées + des déclencheurs impératifs, et quelques
// petits composants de rendu (barre de progression, badge série, éclosion du ✓).

export function useQuizJuice() {
  const progressV = useRef(new Animated.Value(0)).current; // 0..1 barre du haut
  const shakeX = useRef(new Animated.Value(0)).current;    // secousse champ (faux)
  const popV = useRef(new Animated.Value(0)).current;      // rebond mot (juste)
  const burstV = useRef(new Animated.Value(0)).current;    // éclosion du ✓
  const streakV = useRef(new Animated.Value(0)).current;   // pulse badge série
  const [burst, setBurst] = useState(false);
  const [streak, setStreak] = useState(0);

  const setProgress = (ratio) => {
    const to = Math.max(0, Math.min(1, ratio || 0));
    Animated.timing(progressV, { toValue: to, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  };

  // firstTry : la série ne monte QUE si la bonne réponse est trouvée du premier coup.
  const onCorrect = (firstTry) => {
    popV.setValue(0);
    Animated.sequence([
      Animated.spring(popV, { toValue: 1, friction: 3.5, tension: 170, useNativeDriver: true }),
      Animated.timing(popV, { toValue: 0, duration: 130, useNativeDriver: true }),
    ]).start();
    setBurst(true);
    burstV.setValue(0);
    Animated.sequence([
      Animated.spring(burstV, { toValue: 1, friction: 5, tension: 140, useNativeDriver: true }),
      Animated.delay(360),
      Animated.timing(burstV, { toValue: 0, duration: 160, useNativeDriver: true }),
    ]).start(({ finished }) => { if (finished) setBurst(false); });
    if (firstTry) {
      setStreak((s) => s + 1);
      streakV.setValue(0);
      Animated.spring(streakV, { toValue: 1, friction: 4, tension: 130, useNativeDriver: true }).start();
    }
  };

  const onWrong = () => {
    shakeX.setValue(0);
    Animated.sequence([
      Animated.timing(shakeX, { toValue: 1, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: -1, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: 0.6, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: 0, duration: 55, useNativeDriver: true }),
    ]).start();
    setStreak(0);
  };

  // Remet TOUT à zéro (relance de quiz) : coupe un burst ✓ encore en cours, la
  // série, et toutes les valeurs animées — sinon l'anim de la partie précédente
  // « bave » sur la première question de la nouvelle.
  const reset = () => {
    setBurst(false);
    setStreak(0);
    progressV.stopAnimation(() => progressV.setValue(0));
    burstV.stopAnimation(() => burstV.setValue(0));
    popV.stopAnimation(() => popV.setValue(0));
    streakV.stopAnimation(() => streakV.setValue(0));
    shakeX.stopAnimation(() => shakeX.setValue(0));
  };

  return {
    burstV, burst, streak,
    setProgress, onCorrect, onWrong, reset,
    resetStreak: () => setStreak(0),
    popScale: popV.interpolate({ inputRange: [0, 1], outputRange: [1, 1.22] }),
    shakeTx: shakeX.interpolate({ inputRange: [-1, 1], outputRange: [-11, 11] }),
    streakScale: streakV.interpolate({ inputRange: [0, 1], outputRange: [1.4, 1], extrapolate: 'clamp' }),
    burstScale: burstV.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1], extrapolate: 'clamp' }),
    progressW: progressV.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
  };
}

export function QuizProgressBar({ progressW }) {
  return (
    <View style={{ height: 5, backgroundColor: '#eceef3' }}>
      <Animated.View style={{ height: '100%', width: progressW, backgroundColor: COLORS.jiayou, borderTopRightRadius: 3, borderBottomRightRadius: 3 }} />
    </View>
  );
}

export function StreakBadge({ streak, streakScale, label }) {
  if (streak < 2) return null;
  return (
    <Animated.View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#fff3e0', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, marginTop: 12, transform: [{ scale: streakScale }] }}>
      <Text style={{ fontSize: 15 }}>🔥</Text>
      <Text style={{ color: '#e8590c', fontWeight: '800', fontSize: 14 }}>{streak} {label}</Text>
    </Animated.View>
  );
}

export function SuccessBurst({ burst, burstV, burstScale }) {
  if (!burst) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: COLORS.success, alignItems: 'center', justifyContent: 'center', opacity: burstV, transform: [{ scale: burstScale }], shadowColor: COLORS.success, shadowOpacity: 0.4, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 8 }}>
        <Ionicons name="checkmark" size={56} color="#fff" />
      </Animated.View>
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
