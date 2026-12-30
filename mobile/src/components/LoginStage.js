import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, Text, View } from 'react-native';
import { onReveal } from '../bootReveal';
import NavBarLottie from './NavBarLottie';
import { fxTap, fxImpact } from '../onboardingFx';

// Décor vivant de la page de connexion : caractères flottants à toucher, titre 加油!
// qui rebondit, chat couché sur la carte. Tout en Animated + driver natif.

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { if (alive) setReduce(!!v); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return reduce;
}

const CHARS = [
  { c: '月', py: 'yuè', en: 'moon', x: '7%', y: '5%', size: 44 },
  { c: '茶', py: 'chá', en: 'tea', x: '78%', y: '4%', size: 52 },
  { c: '山', py: 'shān', en: 'mountain', x: '12%', y: '18%', size: 34 },
  { c: '龙', py: 'lóng', en: 'dragon', x: '80%', y: '17%', size: 38 },
  { c: '花', py: 'huā', en: 'flower', x: '8%', y: '86%', size: 46 },
  { c: '火', py: 'huǒ', en: 'fire', x: '44%', y: '90%', size: 36 },
  { c: '鱼', py: 'yú', en: 'fish', x: '77%', y: '85%', size: 48 },
];

function FloatingChar({ item, index, open, onPress, still }) {
  const float = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (still) { float.setValue(0); return undefined; }
    const half = { duration: 2200 + index * 260, easing: Easing.inOut(Easing.sin), useNativeDriver: true };
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(float, { toValue: 1, ...half }),
      Animated.timing(float, { toValue: 0, ...half }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [still]);

  useEffect(() => {
    Animated.spring(pop, { toValue: open ? 1 : 0, speed: 16, bounciness: open ? 14 : 0, useNativeDriver: true }).start();
  }, [open]);

  const side = index % 2 ? 1 : -1;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: item.x, top: item.y, zIndex: open ? 2 : 0 }}>
      <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={`${item.c}, ${item.en}`} style={{ alignItems: 'center' }}>
        <Animated.Text
          style={{
            fontSize: item.size, lineHeight: item.size * 1.25, fontWeight: '800', color: '#fff',
            opacity: pop.interpolate({ inputRange: [0, 1], outputRange: [0.24, 1], extrapolate: 'clamp' }),
            transform: [
              { translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -14] }) },
              { rotate: float.interpolate({ inputRange: [0, 1], outputRange: [`${side * -5}deg`, `${side * 5}deg`] }) },
              { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) },
            ],
          }}
        >
          {item.c}
        </Animated.Text>
        {/* Largeur fixe centrée sur le caractère : la bulle ne décale jamais rien. */}
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute', top: item.size * 1.25 + 2, width: 110, alignItems: 'center',
            opacity: pop.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
            transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
          }}
        >
          <View style={{ backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, alignItems: 'center' }}>
            <Text style={{ color: '#0d6efd', fontSize: 13, fontWeight: '800' }}>{item.py}</Text>
            <Text style={{ color: '#1d1d1f', fontSize: 11, fontWeight: '600' }}>{item.en}</Text>
          </View>
        </Animated.View>
      </Pressable>
    </View>
  );
}

export function FloatingChars() {
  const [open, setOpen] = useState(-1);
  const still = useReduceMotion();
  const timer = useRef(null);
  const show = (i) => {
    clearTimeout(timer.current);
    setOpen(i);
    timer.current = setTimeout(() => setOpen(-1), 2200);
  };
  // Un caractère s'ouvre tout seul une fois : on comprend qu'ils se touchent.
  useEffect(() => {
    timer.current = setTimeout(() => show(1), 1600);
    return () => clearTimeout(timer.current);
  }, []);
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
      <View pointerEvents="none" style={{ position: 'absolute', width: 420, height: 420, borderRadius: 210, right: -170, top: -150, backgroundColor: 'rgba(255,255,255,0.07)' }} />
      <View pointerEvents="none" style={{ position: 'absolute', width: 360, height: 360, borderRadius: 180, left: -160, bottom: -120, backgroundColor: 'rgba(255,255,255,0.06)' }} />
      {CHARS.map((item, i) => (
        <FloatingChar key={item.c} item={item} index={i} still={still} open={open === i} onPress={() => { fxTap(); show(i); }} />
      ))}
    </View>
  );
}

// 加油! : les signes apparaissent en douceur, puis font la vague quand on les touche.
export function BouncyTitle({ compact }) {
  const drops = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  const hops = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  useEffect(() => {
    const off = onReveal(() => Animated.stagger(90, drops.map((d) => Animated.timing(d, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }))).start());
    return off;
  }, []);
  const wave = () => {
    fxImpact();
    Animated.stagger(80, hops.map((h) => Animated.sequence([
      Animated.timing(h, { toValue: 1, duration: 150, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(h, { toValue: 0, speed: 12, bounciness: 16, useNativeDriver: true }),
    ]))).start();
  };
  const size = compact ? 40 : 68;
  return (
    <Pressable onPress={wave} accessibilityRole="header" accessibilityLabel="加油!" style={{ flexDirection: 'row' }}>
      {['加', '油', '!'].map((ch, i) => (
        <Animated.Text
          key={ch}
          style={{
            color: '#fff', fontSize: size, lineHeight: size * 1.25, fontWeight: '800',
            textShadowColor: 'rgba(0,0,0,0.18)', textShadowOffset: { width: 0, height: 4 }, textShadowRadius: 14,
            opacity: drops[i].interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
            transform: [
              { translateY: Animated.add(
                drops[i].interpolate({ inputRange: [0, 1], outputRange: [18, 0] }),
                hops[i].interpolate({ inputRange: [0, 1], outputRange: [0, -22] }),
              ) },
            ],
          }}
        >
          {ch}
        </Animated.Text>
      ))}
    </Pressable>
  );
}

// Le chat dort sur le bord de la carte. On le touche : il sursaute et dit 喵 (miāo).
const CAT = 190;
const CAT_INSET = 58; // vide sous les pattes dans l'animation
export function CardCat({ hidden }) {
  const jump = useRef(new Animated.Value(0)).current;
  const meow = useRef(new Animated.Value(0)).current;
  const poke = () => {
    fxImpact();
    jump.stopAnimation(); meow.stopAnimation();
    Animated.sequence([
      Animated.timing(jump, { toValue: 1, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(jump, { toValue: 0, speed: 14, bounciness: 14, useNativeDriver: true }),
    ]).start();
    Animated.sequence([
      Animated.spring(meow, { toValue: 1, speed: 18, bounciness: 14, useNativeDriver: true }),
      Animated.delay(900),
      Animated.timing(meow, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start();
  };
  return (
    <View pointerEvents="box-none" style={{ height: hidden ? 0 : 58, zIndex: 2, alignItems: 'center', display: hidden ? 'none' : 'flex' }}>
      <Animated.View pointerEvents="none" style={{ position: 'absolute', bottom: -CAT_INSET,
        // Il s'étire depuis ses pattes : la ligne de sol reste posée sur la carte.
        transformOrigin: ['50%', CAT - CAT_INSET, 0],
        transform: [
          { scaleY: jump.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] }) },
          { scaleX: jump.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] }) },
        ],
      }}>
        <NavBarLottie size={CAT} />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute', bottom: 46, left: '50%', marginLeft: 44, backgroundColor: '#fff',
          borderRadius: 14, borderBottomLeftRadius: 4, paddingHorizontal: 10, paddingVertical: 5,
          opacity: meow.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
          transform: [{ scale: meow.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }],
        }}
      >
        <Text style={{ color: '#20001a', fontSize: 14, fontWeight: '800' }}>喵! <Text style={{ color: '#6c757d', fontSize: 12, fontWeight: '600' }}>miāo</Text></Text>
      </Animated.View>
      <Pressable onPress={poke} accessibilityRole="button" accessibilityLabel="Cat" style={{ width: 130, height: 58 }} />
    </View>
  );
}
