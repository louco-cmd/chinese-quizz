import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Image, Pressable, Animated, Easing, PanResponder } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE } from '../api';
import { useT } from '../i18n';
import { COLORS } from '../theme';
import { fxTap } from '../onboardingFx';
import HanziStroke from './HanziStroke';

// « Time machine » d'un caractère (images EVOBC) : une frise des formes anciennes au
// caractère d'aujourd'hui. Chaque époque a sa matière (fond) et son encre. À l'ouverture
// elle se joue toute seule ; on reprend la main sur la frise ou en glissant sur le glyphe.
//
// `pos` (0 → N−1) pilote tout en animation native : seul un changement d'époque re-rend.
const TRAD = 98;   // forme traditionnelle, seulement si elle diffère de la simplifiée
const MODERN = 99; // caractère actuel, tracé trait par trait

const ERAS = {
  0: { zh: '甲骨文', bg: '#f3e4c9', ink: '#4a2f1b' },
  1: { zh: '金文', bg: '#cfe1d6', ink: '#1f4a3c' },
  2: { zh: '春秋', bg: '#dde4cd', ink: '#3b4623' },
  3: { zh: '战国', bg: '#eee0b0', ink: '#4b3a12' },
  4: { zh: '篆书', bg: '#f6dad4', ink: '#8c1f17' },
  5: { zh: '隶书', bg: '#efe7da', ink: '#2b2622' },
  98: { zh: '繁体', bg: '#e6eaf4', ink: '#1a1a2e' },
  99: { zh: '楷书', bg: '#e8f0ff', ink: '#1a1a2e' },
};

const TEXT = {
  en: {
    0: ['Oracle bone script', 'around 1200 BC', 'Carved into turtle shells and ox bones, to question the spirits.'],
    1: ['Bronze script', 'around 1000 BC', 'Cast in bronze vessels, with rounder, thicker strokes.'],
    2: ['Spring and Autumn', '770 – 476 BC', 'Each state starts writing in its own style.'],
    3: ['Warring States', '475 – 221 BC', 'Brushed on bamboo strips: faster, and different in every state.'],
    4: ['Seal script', '221 BC', 'The first emperor imposes one script. It is still used on seals.'],
    5: ['Clerical script', '206 BC – 220 AD', 'Officials write faster: curves become straight strokes.'],
    98: ['Traditional form', 'still used today', 'Written this way in Taiwan, Hong Kong and Macau.'],
    99: ['Today', '', 'Tap the character to see its strokes again.'],
    play: 'Travel through time', back: 'Pause',
  },
  fr: {
    0: ['Écriture sur os', 'vers 1200 av. J.-C.', 'Gravée sur des carapaces et des os, pour interroger les esprits.'],
    1: ['Écriture sur bronze', 'vers 1000 av. J.-C.', 'Coulée dans des vases en bronze, aux traits plus ronds et épais.'],
    2: ['Printemps et Automnes', '770 – 476 av. J.-C.', 'Chaque royaume commence à écrire à sa façon.'],
    3: ['Royaumes combattants', '475 – 221 av. J.-C.', 'Au pinceau sur du bambou : plus vite, et différemment partout.'],
    4: ['Style sigillaire', '221 av. J.-C.', 'Le premier empereur impose une seule écriture. Elle sert encore sur les sceaux.'],
    5: ['Style des scribes', '206 av. – 220 ap. J.-C.', 'Les fonctionnaires écrivent plus vite : les courbes deviennent des traits.'],
    98: ['Forme traditionnelle', 'encore utilisée', 'On l’écrit ainsi à Taïwan, Hong Kong et Macao.'],
    99: ['Aujourd’hui', '', 'Touche le caractère pour revoir ses traits.'],
    play: 'Remonter le temps', back: 'Pause',
  },
  zh: {
    0: ['甲骨文', '约公元前1200年', '刻在龟甲和兽骨上，用来占卜。'],
    1: ['金文', '约公元前1000年', '铸在青铜器上，笔画更圆、更粗。'],
    2: ['春秋文字', '公元前770–476年', '各国开始有自己的写法。'],
    3: ['战国文字', '公元前475–221年', '用毛笔写在竹简上，写得更快，各国不同。'],
    4: ['篆书', '公元前221年', '秦始皇统一文字，至今仍用于印章。'],
    5: ['隶书', '公元前206–公元220年', '官吏为了写得更快，把曲线变成了直线。'],
    98: ['繁体字', '至今仍在使用', '台湾、香港和澳门这样书写。'],
    99: ['今天', '', '点一下汉字，再看一遍笔顺。'],
    play: '穿越时间', back: '暂停',
  },
};

const HERO = 196;
const GLYPH = 158;
const KNOB = 26;

export default function TimeMachine({ char, trad, eras, badge }) {
  const { lang } = useT();
  const L = TEXT[lang] || TEXT.en;
  const stops = useMemo(() => [...[...(eras || [])].filter((e) => ERAS[e]).sort((a, b) => a - b), ...(trad ? [TRAD] : []), MODERN], [char]);
  const N = stops.length;
  const last = N - 1;

  const pos = useRef(new Animated.Value(0)).current;
  const grab = useRef(new Animated.Value(0)).current;
  const caption = useRef(new Animated.Value(1)).current;
  const at = useRef(0);
  const [cur, setCur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [strokes, setStrokes] = useState(0); // incrémenté → les traits se rejouent
  const [trackW, setTrackW] = useState(0);
  const anim = useRef(null);

  useEffect(() => {
    const id = pos.addListener(({ value }) => {
      const i = Math.max(0, Math.min(last, Math.round(value)));
      if (i === at.current) return;
      at.current = i;
      fxTap();
      setCur(i);
      if (i === last) setStrokes((n) => n + 1);
      caption.setValue(0);
      Animated.timing(caption, { toValue: 1, duration: 260, useNativeDriver: true }).start();
    });
    return () => { pos.removeListener(id); anim.current?.stop(); };
  }, []);

  const stop = () => { anim.current?.stop(); anim.current = null; setPlaying(false); };
  function play() {
    if (N < 2) return;
    stop();
    pos.setValue(0);
    setPlaying(true);
    const steps = [Animated.delay(550)];
    for (let i = 1; i < N; i += 1) {
      steps.push(Animated.timing(pos, { toValue: i, duration: 480, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }));
      if (i < last) steps.push(Animated.delay(520));
    }
    const a = Animated.sequence(steps);
    anim.current = a;
    a.start(({ finished }) => { if (finished) { anim.current = null; setPlaying(false); } });
  }

  // Départ automatique quand toutes les images sont là (ou après 1,8 s si le réseau traîne).
  const waiting = useRef(stops.filter((e) => e < TRAD).length);
  const started = useRef(false);
  const begin = () => { if (!started.current) { started.current = true; play(); } };
  useEffect(() => {
    if (!waiting.current) { begin(); return undefined; }
    const id = setTimeout(begin, 1800);
    return () => clearTimeout(id);
  }, []);
  const loaded = () => { waiting.current -= 1; if (waiting.current <= 0) begin(); };

  // Gestes. Les handlers sont créés une fois → ils lisent `g`, toujours à jour.
  const g = useRef({});
  g.current = {
    trackW,
    go: (v) => pos.setValue(Math.max(0, Math.min(last, v))),
    take: () => { started.current = true; stop(); Animated.spring(grab, { toValue: 1, friction: 5, useNativeDriver: true }).start(); },
    drop: () => {
      Animated.spring(grab, { toValue: 0, friction: 5, useNativeDriver: true }).start();
      Animated.spring(pos, { toValue: at.current, friction: 8, tension: 90, useNativeDriver: true }).start();
    },
  };
  const from = useRef(0);
  const track = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      const { take, go, trackW: w } = g.current;
      take();
      if (!w) return;
      from.current = ((e.nativeEvent.locationX - KNOB / 2) / w) * last;
      go(from.current);
    },
    onPanResponderMove: (_, s) => { if (g.current.trackW) g.current.go(from.current + (s.dx / g.current.trackW) * last); },
    onPanResponderRelease: () => g.current.drop(),
    onPanResponderTerminate: () => g.current.drop(),
  })).current;
  // Sur le glyphe : 70 px = une époque. Vertical → le défilement de la fiche garde la main.
  const hero = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, s) => last > 0 && Math.abs(s.dx) > 8 && Math.abs(s.dx) > Math.abs(s.dy) * 1.3,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { from.current = at.current; g.current.take(); },
    onPanResponderMove: (_, s) => g.current.go(from.current + s.dx / 70),
    onPanResponderRelease: () => g.current.drop(),
    onPanResponderTerminate: () => g.current.drop(),
  })).current;

  // Chaque forme tient nette autour de son époque, puis bascule vite dans la suivante.
  const near = (i, out, inn) => pos.interpolate({ inputRange: [i - 0.65, i - 0.35, i + 0.35, i + 0.65], outputRange: [out, inn, inn, out], extrapolate: 'clamp' });
  const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 };
  const slideX = (w) => (N > 1 ? pos.interpolate({ inputRange: [0, last], outputRange: [0, w], extrapolate: 'clamp' }) : 0);
  const [name, date, story] = L[stops[cur]];

  return (
    <View style={{ width: '100%' }}>
      <View {...hero.panHandlers} style={{ height: HERO, borderRadius: 22, overflow: 'hidden', backgroundColor: ERAS[stops[0]].bg, alignItems: 'center', justifyContent: 'center' }}>
        {/* Matières empilées : chacune recouvre la précédente en arrivant. */}
        {stops.map((e, i) => (i ? (
          <Animated.View key={`bg${e}`} pointerEvents="none" style={[fill, { backgroundColor: ERAS[e].bg, opacity: pos.interpolate({ inputRange: [i - 0.65, i - 0.35], outputRange: [0, 1], extrapolate: 'clamp' }) }]} />
        ) : null))}

        {stops.map((e, i) => (
          <Animated.View key={e} pointerEvents={i === cur ? 'auto' : 'none'} style={{ position: 'absolute', width: GLYPH, height: GLYPH, alignItems: 'center', justifyContent: 'center', opacity: near(i, 0, 1), transform: [{ scale: near(i, 0.86, 1) }] }}>
            {e === MODERN ? <HanziStroke char={char} size={GLYPH} replayKey={strokes} />
              : e === TRAD ? <Text allowFontScaling={false} style={{ fontSize: GLYPH * 0.78, lineHeight: GLYPH, color: ERAS[e].ink, includeFontPadding: false }}>{trad}</Text>
              : <Image source={{ uri: `${API_BASE}/api/m/evolution/${encodeURIComponent(char)}/${e}` }} onLoadEnd={loaded} fadeDuration={0} resizeMode="contain" style={{ width: GLYPH, height: GLYPH, tintColor: ERAS[e].ink }} />}
          </Animated.View>
        ))}

        <View pointerEvents="none" style={{ position: 'absolute', top: 12, right: 12 }}>{badge}</View>
        {N > 1 ? (
          <Pressable onPress={playing ? stop : play} hitSlop={10} accessibilityRole="button" accessibilityLabel={playing ? L.back : L.play}
            style={{ position: 'absolute', left: 12, bottom: 12, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.75)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={playing ? 'pause' : 'play'} size={19} color="#1a1a2e" style={{ marginLeft: playing ? 0 : 2 }} />
          </Pressable>
        ) : null}
      </View>

      {N > 1 ? (
        <>
          <View {...track.panHandlers} style={{ height: 44, marginTop: 6, justifyContent: 'center' }}>
            <View pointerEvents="none" onLayout={(e) => setTrackW(e.nativeEvent.layout.width)} style={{ marginHorizontal: KNOB / 2, height: 6, borderRadius: 3, backgroundColor: '#e6e9ef', overflow: 'hidden' }}>
              <Animated.View style={{ width: trackW, height: 6, marginLeft: -trackW, backgroundColor: COLORS.jiayou, transform: [{ translateX: slideX(trackW) }] }} />
            </View>
            {stops.map((e, i) => (
              <View key={e} pointerEvents="none" style={{ position: 'absolute', left: KNOB / 2 + (i / last) * trackW - 5, width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: '#fff', backgroundColor: i <= cur ? COLORS.jiayou : '#c4c9d2' }} />
            ))}
            <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: COLORS.jiayou, borderWidth: 4, borderColor: '#fff', shadowColor: '#0b1a40', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 5, elevation: 4, transform: [{ translateX: slideX(trackW) }, { scale: grab.interpolate({ inputRange: [0, 1], outputRange: [1, 1.3] }) }] }} />
          </View>
          {/* Hauteur fixe : la fiche ne bouge pas d'une époque à l'autre. */}
          <Animated.View style={{ minHeight: 82, alignItems: 'center', opacity: caption, transform: [{ translateY: caption.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>
            <Text style={{ fontSize: 15.5, fontWeight: '800', color: '#1a1a2e', textAlign: 'center' }}>{lang === 'zh' ? name : `${name} · ${ERAS[stops[cur]].zh}`}</Text>
            {date ? <Text style={{ fontSize: 13, fontWeight: '700', color: COLORS.jiayou, marginTop: 2 }}>{date}</Text> : null}
            <Text style={{ fontSize: 13.5, lineHeight: 19, color: '#4b5565', textAlign: 'center', marginTop: 4, maxWidth: 290 }}>{story}</Text>
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}
