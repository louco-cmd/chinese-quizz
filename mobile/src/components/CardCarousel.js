import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Pressable, Animated, Easing, PanResponder, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { feedbackNudge } from '../quizFeedback';

const WEB = Platform.OS === 'web';
const DOT = 7; const STEP = 15; // points de repère : diamètre, espacement

// Paquet de cartes à feuilleter : chaque carte s'arrête pile au centre, ses voisines
// s'inclinent et s'assombrissent. Toucher une voisine l'amène au centre ; tirer vers
// le bas ferme. Tout suit le doigt sur le fil natif (aucun rendu React pendant le geste).
//   count · size { w, h } · gap · renderCard(i, { active, shine }) · slotRef(i, noeud)
//   first : carte de départ · onIndex(i) · onClose · hidden(i) : carte masquée (elle s'envole)
export default function CardCarousel({ count, size, gap = 14, renderCard, slotRef, first = 0, onIndex, onClose, hidden }) {
  const { width } = useWindowDimensions();
  const item = size.w + gap;
  const side = Math.max(0, (width - size.w) / 2);
  const start = Math.min(first, count - 1);
  const x = useRef(new Animated.Value(start * item)).current;
  const enter = useRef(new Animated.Value(0)).current;
  const shine = useRef(new Animated.Value(0)).current;
  const pull = useRef(new Animated.Value(0)).current;
  const list = useRef(null);
  const [index, setIndex] = useState(start);
  const at = useRef(start);
  const cb = useRef({}); cb.current = { onIndex, onClose };

  useEffect(() => {
    Animated.timing(enter, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    const glint = () => { shine.setValue(0); Animated.timing(shine, { toValue: 1, duration: 700, delay: 60, useNativeDriver: true }).start(); };
    glint();
    if (WEB && start) requestAnimationFrame(() => list.current?.scrollTo({ x: start * item, animated: false }));
    const id = x.addListener(({ value }) => {
      const i = Math.max(0, Math.min(count - 1, Math.round(value / item)));
      if (i === at.current) return;
      at.current = i; setIndex(i); cb.current.onIndex?.(i);
      feedbackNudge(); // petit cran sous le doigt à chaque carte
      glint();
    });
    return () => x.removeListener(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goTo = (i) => list.current?.scrollTo({ x: Math.max(0, Math.min(i, count - 1)) * item, animated: true });

  // Tirer vers le bas = fermer (tactile). Le geste horizontal reste au défilement.
  const pan = useMemo(() => {
    const back = () => Animated.spring(pull, { toValue: 0, friction: 9, tension: 70, useNativeDriver: true }).start();
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => !WEB && g.dy > 12 && g.dy > Math.abs(g.dx) * 1.8,
      onPanResponderMove: (_, g) => pull.setValue(g.dy > 0 ? g.dy : g.dy * 0.15),
      onPanResponderRelease: (_, g) => {
        if (g.dy < 120 && g.vy < 0.9) { back(); return; }
        Animated.timing(pull, { toValue: 700, duration: 200, easing: Easing.in(Easing.quad), useNativeDriver: true }).start();
        cb.current.onClose?.();
      },
      onPanResponderTerminate: back,
    });
  }, [pull]);

  const arrow = (dir, icon) => {
    const off = dir < 0 ? index <= 0 : index >= count - 1;
    return (
      <Pressable accessibilityLabel={dir < 0 ? 'Previous card' : 'Next card'} onPress={() => goTo(index + dir)} disabled={off} hitSlop={8} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center', opacity: off ? 0.3 : 1 }}>
        <Ionicons name={icon} size={24} color="#fff" />
      </Pressable>
    );
  };

  return (
    <Animated.View {...pan.panHandlers} style={{ transform: [{ translateY: pull }, { scale: pull.interpolate({ inputRange: [0, 400], outputRange: [1, 0.86], extrapolate: 'clamp' }) }] }}>
      <Animated.ScrollView
        ref={list}
        horizontal
        showsHorizontalScrollIndicator={false}
        // Ancres exactes : une par carte. « fast » = la carte se pose net, sans glisser.
        snapToOffsets={Array.from({ length: count }, (_, i) => i * item)}
        decelerationRate="fast"
        contentOffset={{ x: start * item, y: 0 }}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true })}
        style={WEB ? { scrollSnapType: 'x mandatory' } : null}
        contentContainerStyle={{ paddingVertical: 22 }}
      >
        {/* Bords : centrent la première et la dernière carte ; les toucher ferme. */}
        <Pressable onPress={onClose} accessible={false} style={{ width: side }} />
        {Array.from({ length: count }, (_, i) => {
          const range = [(i - 1) * item, i * item, (i + 1) * item];
          const by = (a, b, c) => x.interpolate({ inputRange: range, outputRange: [a, b, c], extrapolate: 'clamp' });
          // Arrivée en éventail depuis la droite, chaque carte un peu après la précédente.
          const late = Math.max(0, Math.min(i - start, 2));
          const slide = enter.interpolate({ inputRange: [0, 1], outputRange: [70 + late * 110, 0] });
          return (
            // Cadre extérieur sans transformation : c'est lui que l'ancrage web mesure.
            <View key={i} style={[{ width: size.w, marginRight: i < count - 1 ? gap : 0, zIndex: i === index ? 1 : 0 }, WEB ? { scrollSnapAlign: 'center' } : null]}>
              <Animated.View
                ref={(n) => slotRef?.(i, n)}
                collapsable={false}
                style={{
                  opacity: hidden?.(i) ? 0 : 1,
                  transform: [
                    { perspective: 900 },
                    { translateX: Animated.add(slide, by(-26, 0, 26)) },
                    { translateY: by(12, 0, 12) },
                    { rotateY: by('16deg', '0deg', '-16deg') },
                    { scale: by(0.88, 1, 0.88) },
                  ],
                }}
              >
                {renderCard(i, { active: i === index, shine: i === index ? shine : null })}
                {/* Voile plutôt qu'opacité : une ombre Android en transparence fait un cadre gris. */}
                <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 24, backgroundColor: '#0e122a', opacity: by(0.38, 0, 0.38) }]} />
                {i !== index ? <Pressable accessibilityLabel="Show this card" onPress={() => goTo(i)} style={StyleSheet.absoluteFill} /> : null}
              </Animated.View>
            </View>
          );
        })}
        <Pressable onPress={onClose} accessible={false} style={{ width: side }} />
      </Animated.ScrollView>

      {count > 1 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 22, height: 44, marginTop: 4 }}>
          {WEB && width >= 768 ? arrow(-1, 'chevron-back') : null}
          <View style={{ flexDirection: 'row', width: (count - 1) * STEP + DOT, height: DOT }}>
            {Array.from({ length: count }, (_, i) => <View key={i} style={{ position: 'absolute', left: i * STEP, width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: 'rgba(255,255,255,0.32)' }} />)}
            {/* La pastille blanche suit le doigt entre deux points. */}
            <Animated.View style={{ position: 'absolute', left: -5, width: DOT + 10, height: DOT, borderRadius: DOT / 2, backgroundColor: '#fff', transform: [{ translateX: x.interpolate({ inputRange: [0, Math.max(1, count - 1) * item], outputRange: [0, (count - 1) * STEP], extrapolate: 'clamp' }) }] }} />
          </View>
          {WEB && width >= 768 ? arrow(1, 'chevron-forward') : null}
        </View>
      ) : null}
    </Animated.View>
  );
}
