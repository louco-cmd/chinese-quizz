import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Animated, Easing, PanResponder, PixelRatio } from 'react-native';

// Courbe à parcourir au doigt, façon néobanque. Sans SVG (module natif absent des builds) :
// la ligne est faite de segments pivotés, le lavis sous la courbe de fines colonnes.
//   points   : [{ label, value }] · area=false : ligne seule, l'échelle part du minimum
//   onScrub  : (index | null) → le parent affiche la valeur du jour touché
const LINE = 2.5;
const PAD = 7; // place du point d'extrémité

const px = (n) => PixelRatio.roundToNearestPixel(n);

export default function ScrubChart({ points, height = 150, color = '#fff', wash = 'rgba(255,255,255,0.14)', grid = 'rgba(255,255,255,0.22)', ink = 'rgba(255,255,255,0.8)', surface = '#0d6efd', area = true, onScrub }) {
  const [w, setW] = useState(0);
  const [idx, setIdx] = useState(null);
  const n = points.length;

  const geo = useMemo(() => {
    if (!w || n < 2) return null;
    const vals = points.map((p) => p.value);
    const max = Math.max(...vals, area ? 1 : -Infinity);
    const min = area ? 0 : Math.min(...vals);
    const span = max - min || 1;
    const x = (i) => PAD + (i / (n - 1)) * (w - 2 * PAD);
    const y = (v) => PAD + (1 - (v - min) / span) * (height - 2 * PAD);
    const pts = vals.map((v, i) => ({ x: x(i), y: y(v) }));
    const cols = [];
    if (area) {
      for (let left = px(PAD); left < w - PAD - 0.5;) {
        const right = Math.min(px(left + 3), w - PAD);
        const f = (((left + right) / 2 - PAD) / (w - 2 * PAD)) * (n - 1);
        const i = Math.min(n - 2, Math.max(0, Math.floor(f)));
        const top = pts[i].y + (pts[i + 1].y - pts[i].y) * (f - i);
        cols.push({ left, width: right - left, top });
        left = right;
      }
    }
    return { pts, cols, max, min };
  }, [points, w, height, area]);

  // La courbe se dessine de gauche à droite (fenêtre qui s'ouvre, contenu immobile).
  const draw = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    draw.setValue(0);
    Animated.timing(draw, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [points, w > 0]);

  const live = useRef({});
  live.current = { w, n, onScrub, idx };
  const pick = (locX) => {
    const s = live.current;
    if (!s.w || s.n < 2) return;
    const i = Math.max(0, Math.min(s.n - 1, Math.round(((locX - PAD) / (s.w - 2 * PAD)) * (s.n - 1))));
    if (i === s.idx) return;
    setIdx(i); s.onScrub?.(i);
  };
  const clear = () => { setIdx(null); live.current.onScrub?.(null); };
  useEffect(() => { clear(); }, [points]);

  const start = useRef(0);
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > Math.abs(g.dy),
    // Glissement vertical → on rend la main au défilement de la page.
    onPanResponderTerminationRequest: (_, g) => Math.abs(g.dy) > Math.abs(g.dx),
    onShouldBlockNativeResponder: () => false,
    onPanResponderGrant: (e) => { start.current = e.nativeEvent.locationX; pick(start.current); },
    onPanResponderMove: (_, g) => pick(start.current + g.dx),
    onPanResponderRelease: clear,
    onPanResponderTerminate: clear,
  })).current;

  const at = geo ? geo.pts[idx ?? n - 1] : null;
  return (
    <View>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} {...pan.panHandlers} style={{ height }}>
        {geo ? (
          <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width: w, height }}>
            {/* Repères : maximum et base. */}
            <View style={{ position: 'absolute', left: 0, right: 0, top: PAD, height: 1, backgroundColor: grid }} />
            <View style={{ position: 'absolute', left: 0, right: 0, top: height - PAD, height: 1, backgroundColor: grid }} />

            <Animated.View style={{ width: w, height, overflow: 'hidden', transform: [{ translateX: draw.interpolate({ inputRange: [0, 1], outputRange: [-w, 0] }) }] }}>
              <Animated.View style={{ width: w, height, transform: [{ translateX: draw.interpolate({ inputRange: [0, 1], outputRange: [w, 0] }) }] }}>
                {geo.cols.map((c) => (
                  <View key={c.left} style={{ position: 'absolute', left: c.left, width: c.width, top: c.top, bottom: PAD, backgroundColor: wash }} />
                ))}
                {geo.pts.slice(1).map((b, i) => {
                  const a = geo.pts[i];
                  const len = Math.hypot(b.x - a.x, b.y - a.y) + LINE * 0.6; // léger recouvrement = jointure
                  return (
                    <View key={i} style={{
                      position: 'absolute', width: len, height: LINE, borderRadius: LINE / 2, backgroundColor: color,
                      left: (a.x + b.x) / 2 - len / 2, top: (a.y + b.y) / 2 - LINE / 2,
                      transform: [{ rotate: `${Math.atan2(b.y - a.y, b.x - a.x)}rad` }],
                    }} />
                  );
                })}
              </Animated.View>
            </Animated.View>

            {idx != null ? <View style={{ position: 'absolute', left: at.x - 0.5, top: 0, bottom: 0, width: 1, backgroundColor: ink }} /> : null}
            <Animated.View style={{ position: 'absolute', left: at.x - 7, top: at.y - 7, width: 14, height: 14, borderRadius: 7, backgroundColor: color, borderWidth: 2, borderColor: surface, opacity: draw.interpolate({ inputRange: [0, 0.9, 1], outputRange: [0, 0, 1] }) }} />
          </View>
        ) : null}
      </View>

      {geo ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
          <Text style={{ fontSize: 11.5, fontWeight: '600', color: ink }}>{points[0].label}</Text>
          <Text style={{ fontSize: 11.5, fontWeight: '600', color: ink }}>{area ? `best day: ${geo.max}` : `${geo.min} → ${geo.max}`}</Text>
          <Text style={{ fontSize: 11.5, fontWeight: '600', color: ink }}>Today</Text>
        </View>
      ) : null}
    </View>
  );
}
