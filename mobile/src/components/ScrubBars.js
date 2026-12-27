import { useEffect, useRef } from 'react';
import { View, Text, Animated, Easing } from 'react-native';
import useScrub from './useScrub';

// Graphe en barres à parcourir au doigt (même geste et mêmes couleurs que ScrubChart).
//   points : [{ label, value }] · onScrub : (index | null)
export default function ScrubBars({ points, height = 150, color = '#fff', grid = 'rgba(255,255,255,0.22)', ink = 'rgba(255,255,255,0.8)', unit = 'day', onScrub }) {
  const n = points.length;
  const max = Math.max(...points.map((p) => p.value), 1);
  const { idx, bind } = useScrub({ points, onScrub, indexAt: (x, w) => Math.floor((x / w) * n) });

  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    grow.setValue(0);
    Animated.timing(grow, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [points]);

  const axis = { fontSize: 11.5, fontWeight: '600', color: ink };
  return (
    <View>
      <View {...bind} accessible accessibilityLabel={points.map((p) => `${p.label}: ${p.value}`).join(', ')}
        style={{ height, overflow: 'hidden', borderBottomWidth: 1, borderBottomColor: grid }}>
        <Animated.View pointerEvents="none" style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', transform: [{ translateY: grow.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }] }}>
          {points.map((p, i) => (
            <View key={i} style={{ flex: 1, alignItems: 'center', paddingHorizontal: 1, opacity: idx == null || idx === i ? 1 : 0.35 }}>
              {p.value > 0 ? <View style={{ width: '100%', maxWidth: 24, height: Math.max(3, (p.value / max) * (height - 6)), backgroundColor: color, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} /> : null}
            </View>
          ))}
        </Animated.View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        <Text style={axis}>{points[0].label}</Text>
        <Text style={axis}>{`best ${unit}: ${max}`}</Text>
        <Text style={axis}>Today</Text>
      </View>
    </View>
  );
}
