import { useEffect, useRef } from 'react';
import { View, Text, Animated, Easing } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';

// Mot capturé sur l'accueil : la carte reçoit son tampon ✓, puis plonge dans l'onglet
// Collection. Moins d'une seconde : on capture souvent, ça ne doit jamais faire attendre.
//   from / to : centres { x, y } · size : { w, h } de la carte · onDive : le fond peut s'effacer
export default function CaptureFly({ word, isZh, from, to, size, onDive, onLand }) {
  const stamp = useRef(new Animated.Value(0)).current;
  const x = useRef(new Animated.Value(0)).current;
  const y = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let alive = true;
    const dive = { duration: 540, useNativeDriver: true };
    const a = Animated.timing(stamp, { toValue: 1, duration: 260, easing: Easing.out(Easing.back(2.2)), useNativeDriver: true });
    const b = Animated.sequence([
      Animated.delay(110),
      Animated.parallel([
        Animated.timing(x, { toValue: 1, easing: Easing.inOut(Easing.quad), ...dive }),
        Animated.timing(y, { toValue: 1, easing: Easing.in(Easing.back(1.3)), ...dive }), // petit élan vers le haut
      ]),
    ]);
    a.start(({ finished }) => {
      if (!finished || !alive) return;
      onDive();
      b.start((r) => { if (r.finished && alive) onLand(); });
    });
    return () => { alive = false; a.stop(); b.stop(); };
  }, []);

  const go = (v, a, b) => v.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
  return (
    <Animated.View pointerEvents="none" style={{
      position: 'absolute', left: from.x - size.w / 2, top: from.y - size.h / 2, width: size.w, height: size.h,
      backgroundColor: '#f4f7ff', borderRadius: 24, borderWidth: 2, borderColor: COLORS.jiayou, alignItems: 'center', justifyContent: 'center', padding: 22,
      paddingBottom: 78, // place du bouton de la vraie carte : le mot ne bouge pas au départ
      opacity: y.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0], extrapolate: 'clamp' }), // sur y : elle disparaît DANS l'onglet
      transform: [
        { translateX: go(x, 0, to.x - from.x) },
        { translateY: go(y, 0, to.y - from.y) },
        { scale: Animated.multiply(stamp.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.05, 1] }), y.interpolate({ inputRange: [0, 1], outputRange: [1, 0.1], extrapolate: 'clamp' })) },
        { rotate: x.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-9deg'] }) },
      ],
    }}>
      <Text numberOfLines={isZh ? 1 : 3} adjustsFontSizeToFit style={{ fontSize: isZh ? 52 : 30, fontWeight: '800', color: COLORS.jiayou, textAlign: 'center' }}>{word.chinese}</Text>
      {isZh && word.pinyin ? <Text style={{ color: '#6c757d', fontSize: 18, marginTop: 10 }}>{word.pinyin}</Text> : null}
      {word.english ? <Text numberOfLines={3} style={{ color: '#1a1a2e', fontWeight: '600', fontSize: 16, marginTop: 6, textAlign: 'center' }}>{word.english}</Text> : null}
      <Animated.View style={{ position: 'absolute', top: 16, right: 16, width: 54, height: 54, borderRadius: 27, backgroundColor: COLORS.success, alignItems: 'center', justifyContent: 'center', opacity: stamp.interpolate({ inputRange: [0, 0.3], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ scale: go(stamp, 2, 1) }] }}>
        <Ionicons name="checkmark" size={34} color="#fff" />
      </Animated.View>
    </Animated.View>
  );
}
