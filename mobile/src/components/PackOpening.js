import { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, Animated, Easing, StyleSheet, useWindowDimensions } from 'react-native';
import { COLORS } from '../theme';
import { fxTap, fxImpact, fxSuccess } from '../onboardingFx';
import { tintOf } from './StarterWords';
import { Confetti } from './quizJuice';

// Ouverture d'un pack : la carte grandit depuis sa place dans la grille (`from`), ses mots
// défilent un par un, puis elle plonge vers `to` (onglet Collection). Un tap passe la suite.
// Avec `finale` (fonction qui reçoit `close`), elle s'arrête d'abord sur cet écran de fin ;
// close(fn) la fait plonger puis appelle fn. `total` : mots du pack si on n'en montre que
// quelques-uns. `cover` / `coverBg` : illustration du pack.
//   from : { x, y, w } centre + largeur de la carte · to : { x, y } centre visé
const MOVE = 270; // glissement d'un mot au suivant
const HOLD = 150; // temps de lecture une fois centré
const ITEM = 156;

export default function PackOpening({ words, total = words.length, title, cover, coverBg = COLORS.jiayouContainer, skipLabel, from, to, finale, onDone }) {
  const { width, height } = useWindowDimensions();
  const cardW = Math.min(width - 48, 360);
  const cardH = 330;
  const mid = { x: width / 2, y: height * 0.46 };

  const open = useRef(new Animated.Value(0)).current;  // grille → centre
  const pos = useRef(new Animated.Value(-1)).current;  // mot centré (−1 : hors champ à droite)
  const dive = useRef(new Animated.Value(0)).current;  // centre → onglet
  const end = useRef(new Animated.Value(0)).current;   // écran de fin
  const [shown, setShown] = useState(0);
  const [done, setDone] = useState(false);
  const timer = useRef(null);
  const ending = useRef(false);
  const alive = useRef(true);

  const later = (ms, fn) => { timer.current = setTimeout(fn, ms); };

  function finish() {
    if (!finale) { close(onDone); return; }
    if (done || ending.current) return;
    clearTimeout(timer.current);
    setShown(total);
    setDone(true);
    fxSuccess();
    Animated.spring(end, { toValue: 1, friction: 6, tension: 90, useNativeDriver: true }).start();
  }

  function close(then) {
    if (ending.current) return;
    ending.current = true;
    clearTimeout(timer.current);
    Animated.timing(dive, { toValue: 1, duration: 620, easing: Easing.in(Easing.back(1.2)), useNativeDriver: true })
      .start(() => { if (alive.current) then(); });
  }

  function show(i) {
    if (!alive.current || ending.current) return;
    if (i >= words.length) { later(300, finish); return; }
    setShown(i + 1);
    fxTap();
    Animated.timing(pos, { toValue: i, duration: MOVE, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start();
    later(MOVE + HOLD, () => show(i + 1));
  }

  useEffect(() => {
    fxImpact();
    Animated.timing(open, { toValue: 1, duration: 460, easing: Easing.out(Easing.back(1.15)), useNativeDriver: true }).start();
    later(480, () => show(0));
    return () => { alive.current = false; clearTimeout(timer.current); };
  }, []);

  const clamp = { extrapolate: 'clamp' };
  const at = (v, a, b) => v.interpolate({ inputRange: [0, 1], outputRange: [a, b] });

  return (
    <Pressable onPress={finish} style={[StyleSheet.absoluteFill, { zIndex: 70 }]}>
      <Animated.View style={[StyleSheet.absoluteFill, {
        backgroundColor: 'rgba(11,26,64,0.6)',
        opacity: Animated.multiply(open.interpolate({ inputRange: [0, 1], outputRange: [0, 1], ...clamp }), dive.interpolate({ inputRange: [0, 1], outputRange: [1, 0], ...clamp })),
      }]} />

      <Animated.View
        style={{
          position: 'absolute', left: mid.x - cardW / 2, top: mid.y - cardH / 2, width: cardW, height: cardH,
          backgroundColor: '#fff', borderRadius: 26, overflow: 'hidden',
          opacity: dive.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0], ...clamp }),
          transform: [
            { translateX: Animated.add(at(open, from.x - mid.x, 0), at(dive, 0, to.x - mid.x)) },
            { translateY: Animated.add(at(open, from.y - mid.y, 0), at(dive, 0, to.y - mid.y)) },
            { scale: Animated.multiply(at(open, from.w / cardW, 1), at(dive, 1, 0.1)) },
          ],
        }}
      >
        <View style={{ height: 88, backgroundColor: coverBg, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20 }}>
          {cover || <Text allowFontScaling={false} style={{ fontSize: 38, fontWeight: '700', color: COLORS.jiayou }}>汉</Text>}
          <Text numberOfLines={2} style={{ flex: 1, fontSize: 18, fontWeight: '800', color: '#1a1a2e' }}>{title}</Text>
          <Text style={{ fontSize: 14, fontWeight: '800', color: COLORS.jiayou }}>{shown}/{total}</Text>
        </View>

        <Animated.View
          style={{
            flex: 1, flexDirection: 'row', alignItems: 'center', width: ITEM * words.length,
            transform: [{ translateX: pos.interpolate({ inputRange: [0, 1], outputRange: [cardW / 2 - ITEM / 2, cardW / 2 - ITEM * 1.5] }) }],
          }}
        >
          {words.map((w, i) => {
            const tint = tintOf(i);
            const near = (side, center) => pos.interpolate({ inputRange: [i - 1, i, i + 1], outputRange: [side, center, side], ...clamp });
            return (
              <Animated.View key={`${w.id}:${w.meaning_id}`} style={{ width: ITEM, paddingHorizontal: 5, opacity: near(0.4, 1), transform: [{ scale: near(0.78, 1) }] }}>
                <View style={{ height: 168, borderRadius: 22, backgroundColor: tint.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 }}>
                  <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 46, fontWeight: '800', color: tint.fg }}>{w.chinese}</Text>
                  {w.pinyin ? <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: 15, fontWeight: '600', color: tint.fg, marginTop: 4 }}>{w.pinyin}</Text> : null}
                  {w.english ? <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: 14, fontWeight: '700', color: '#4b5565', marginTop: 6 }}>{w.english.split('/')[0].trim()}</Text> : null}
                </View>
              </Animated.View>
            );
          })}
        </Animated.View>

        <Text style={{ textAlign: 'center', fontSize: 12, fontWeight: '600', color: COLORS.mutedLight, paddingBottom: 14 }}>{done ? ' ' : skipLabel}</Text>

        {done ? (
          <Animated.View style={{ position: 'absolute', left: 0, right: 0, top: 88, bottom: 0, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, opacity: end.interpolate({ inputRange: [0, 0.6], outputRange: [0, 1], ...clamp }), transform: [{ scale: end.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) }] }}>
            {finale(close)}
          </Animated.View>
        ) : null}
      </Animated.View>
      {done ? <Confetti count={30} /> : null}
    </Pressable>
  );
}
