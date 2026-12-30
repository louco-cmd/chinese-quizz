import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, Animated, Easing, AppState, PanResponder, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { useT } from '../i18n';
import { COLORS } from '../theme';
import { langMeta } from '../langs';
import { voiceAvailable, micAccess, listen } from '../voice';
import { feedbackNudge } from '../quizFeedback';
import { catMood } from './catMood';

// Recherche à la voix, d'un seul geste : on reste appuyé sur le chat, l'écran s'assombrit,
// le pouce glisse à gauche (langue de base) ou à droite (langue apprise), on parle, on
// relâche → la recherche part. Rien n'apparaît si le téléphone ne reconnaît pas la voix.
//
// Deux morceaux, de part et d'autre de la barre d'onglets, qui partagent `scene` :
//   VoiceStage (dessous) : fond sombre, langues, mot entendu — le chat reste éclairé.
//   VoiceCat  (dessus)   : zone sensible sur le chat, sa bulle, le voile de la barre.
const WEB = Platform.OS === 'web';
const HOLD = 170; const SLIDE = 38; // ms d'appui · points à glisser avant de choisir
const KEY = 'jiayou_voice'; // { used, seen }
const read = async () => { try { return JSON.parse((WEB ? localStorage.getItem(KEY) : await SecureStore.getItemAsync(KEY)) || '{}') || {}; } catch { return {}; } };
const save = (v) => { try { const s = JSON.stringify(v); if (WEB) localStorage.setItem(KEY, s); else SecureStore.setItemAsync(KEY, s).catch(() => {}); } catch { /* confort */ } };
// « Guitar. » → « Guitar » ; « 吉他。 » → « 吉他 »
const tidy = (s) => (s || '').replace(/[.,!?;:。，！？；：、…"“”]+/g, ' ').replace(/\s+/g, ' ').trim();
const SIGN = { zh: '中', en: 'EN', fr: 'FR' };

let scene = { open: false, side: -1, heard: '', langs: [] };
const watchers = new Set();
const show = (next) => { scene = { ...scene, ...next }; watchers.forEach((f) => f(scene)); };
function useScene() { const [s, set] = useState(scene); useEffect(() => { watchers.add(set); set(scene); return () => { watchers.delete(set); }; }, []); return s; }
const dark = new Animated.Value(0);   // 0 → 1 : écran assombri
const lean = new Animated.Value(0);   // -1 gauche · 0 · 1 droite
const loud = new Animated.Value(0);   // volume de la voix
const ease = (v, toValue, duration = 180) => Animated.timing(v, { toValue, duration, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
const useBarHeight = () => { const { bottom } = useSafeAreaInsets(); return 61 + (bottom > 0 ? bottom + 6 : 12); };

export function VoiceStage() {
  const { t } = useT(); const bar = useBarHeight();
  const { open, side, heard, langs } = useScene();
  const { width } = useWindowDimensions();
  const reach = Math.min(width * 0.31, 170);
  const target = (i) => {
    const on = side === i; const dir = i ? 1 : -1;
    const pick = lean.interpolate({ inputRange: i ? [0, 1] : [-1, 0], outputRange: i ? [0, 1] : [1, 0], extrapolate: 'clamp' });
    return (
      <Animated.View key={i} style={{ position: 'absolute', left: '50%', marginLeft: dir * reach - 48, width: 96, alignItems: 'center', opacity: lean.interpolate({ inputRange: [-1, 0, 1], outputRange: i ? [0.4, 1, 1] : [1, 1, 0.4] }), transform: [{ translateX: dark.interpolate({ inputRange: [0, 1], outputRange: [-dir * 50, 0] }) }] }}>
        <View style={{ width: 84, height: 84, alignItems: 'center', justifyContent: 'center' }}>
          {/* Halo : il grossit avec la voix. */}
          <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 42, backgroundColor: 'rgba(77,148,255,0.35)', opacity: pick, transform: [{ scale: Animated.add(1.12, Animated.multiply(loud, 0.45)) }] }]} />
          <Animated.View style={{ width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? COLORS.jiayou : 'rgba(255,255,255,0.14)', transform: [{ scale: pick.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) }] }}>
            <Text style={{ color: '#fff', fontSize: 28, fontWeight: '800' }}>{SIGN[langs[i]] || (langs[i] || '').toUpperCase()}</Text>
          </Animated.View>
        </View>
        <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700', marginTop: 10 }}>{langs[i] ? langMeta(langs[i]).endonym : ''}</Text>
      </Animated.View>
    );
  };
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(9,14,38,0.94)', opacity: dark }]}>
      <View style={{ position: 'absolute', left: 24, right: 24, top: '26%', alignItems: 'center' }}>
        <Text numberOfLines={2} adjustsFontSizeToFit style={{ color: '#fff', fontSize: heard ? 44 : 26, fontWeight: '800', textAlign: 'center' }}>{heard || t(side < 0 ? 'vc_slide' : 'vc_listening')}</Text>
        <Text style={{ color: 'rgba(255,255,255,0.65)', fontSize: 15, fontWeight: '600', marginTop: 12, textAlign: 'center' }}>{open && side >= 0 ? t('vc_release') : ' '}</Text>
      </View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: bar + 96, height: 122 }}>
        {side < 0 ? (
          <View style={{ position: 'absolute', left: 0, right: 0, top: 30, flexDirection: 'row', justifyContent: 'center', gap: 34 }}>
            <Ionicons name="chevron-back" size={24} color="rgba(255,255,255,0.7)" />
            <Ionicons name="chevron-forward" size={24} color="rgba(255,255,255,0.7)" />
          </View>
        ) : null}
        {target(0)}{target(1)}
      </View>
    </Animated.View>
  );
}

//   langs : [langue de base, langue apprise] · onWord(mot, langue)
export default function VoiceCat({ langs, onWord }) {
  const { t } = useT(); const bar = useBarHeight();
  const [ok] = useState(voiceAvailable);
  const [note, setNote] = useState(null); // bulle : hint | ready | side | nothing | denied | failed
  const prefs = useRef({});
  const live = useRef({}).current; // geste en cours : { held, side, timer, ear, text, turn }
  const cb = useRef({}); cb.current = { onWord, langs };

  useEffect(() => {
    if (!ok) return undefined;
    let timer; let alive = true;
    read().then((p) => {
      if (!alive) return; prefs.current = p;
      // Présentation discrète, aux toutes premières ouvertures seulement.
      if (!p.used && (p.seen || 0) < 4) timer = setTimeout(() => { if (scene.open) return; setNote((n) => n || 'hint'); prefs.current = { ...p, seen: (p.seen || 0) + 1 }; save(prefs.current); }, 2500);
    });
    const app = AppState.addEventListener('change', (s) => { if (s === 'background') close(); });
    return () => { alive = false; clearTimeout(timer); app.remove(); close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok]);
  useEffect(() => {
    if (!note) return undefined;
    const id = setTimeout(() => setNote(null), note === 'denied' ? 6000 : 4500);
    return () => clearTimeout(id);
  }, [note]);

  // Referme tout ; `why` : ce que le chat a à dire.
  function close(why = null) {
    live.turn = (live.turn || 0) + 1; live.held = false; live.side = -1; live.text = '';
    clearTimeout(live.timer); clearTimeout(live.late); live.ear?.abort(); live.ear = null;
    if (scene.open) show({ open: false });
    ease(dark, 0, 200); ease(catMood, 0, 260); ease(lean, 0, 200); ease(loud, 0, 100);
    if (why) setNote(why);
  }
  function deliver() {
    const word = tidy(live.text); const lang = cb.current.langs[live.side];
    if (!word) { close(live.error || 'nothing'); return; }
    prefs.current = { ...prefs.current, used: true }; save(prefs.current);
    feedbackNudge(); close(); cb.current.onWord(word, lang);
  }
  function hear() {
    live.turn = (live.turn || 0) + 1; live.ear?.abort(); live.ear = null; live.text = ''; live.error = null;
    const me = live.turn; const mine = () => me === live.turn; const began = Date.now();
    try {
      live.ear = listen({
        lang: langMeta(cb.current.langs[live.side]).tts,
        onText: (s) => { if (!mine()) return; live.text = s; show({ heard: tidy(s) }); if (WEB) { ease(loud, 0.8, 90); setTimeout(() => mine() && ease(loud, 0.2, 200), 110); } },
        onVolume: (v) => { if (mine()) { ease(loud, v, 110); ease(catMood, 0.5 + v * 0.6, 110); } },
        onEnd: ({ text, error }) => {
          if (!mine()) return;
          live.ear = null; live.text = text; live.error = error;
          if (!live.held) deliver();
          else if (error === 'denied' || error === 'failed') close(error);
          // Silence alors que le pouce est toujours posé : on continue d'écouter.
          else if (!text) live.timer = setTimeout(() => { if (mine() && live.held) hear(); }, Math.max(150, 700 - (Date.now() - began)));
        },
      });
    } catch { close('failed'); }
  }
  async function open() {
    const me = live.turn; setNote(null);
    const access = await micAccess();
    if (access !== 'granted') { close(access === 'denied' ? 'denied' : 'ready'); return; } // la question du téléphone a coupé le geste
    if (me !== live.turn || !live.held) return;
    live.side = -1; lean.setValue(0); loud.setValue(0.1);
    show({ open: true, side: -1, heard: '', langs: cb.current.langs });
    feedbackNudge(); ease(dark, 1, 180); ease(catMood, 0.5, 260);
    if (Math.abs(live.dx || 0) > SLIDE) choose(live.dx);
  }
  function choose(dx) {
    // Il faut vraiment repasser de l'autre côté pour changer : pas d'hésitation au milieu.
    const side = dx < -SLIDE ? 0 : dx > SLIDE ? 1 : live.side;
    if (side === live.side || side < 0) return;
    live.side = side; feedbackNudge(); ease(lean, side ? 1 : -1, 160);
    show({ side, heard: '' }); clearTimeout(live.timer); hear();
  }

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { close(); live.held = true; live.dx = 0; live.timer = setTimeout(open, HOLD); },
    onPanResponderMove: (_, g) => { live.dx = g.dx; if (scene.open) choose(g.dx); },
    onPanResponderRelease: () => {
      if (!live.held) return;
      live.held = false;
      if (!scene.open) { close('hint'); return; }      // simple toucher : on explique
      if (live.side < 0) { close('side'); return; }
      if (!live.ear) { deliver(); return; }            // il avait déjà fini d'écouter
      live.late = setTimeout(deliver, 2500);           // le moteur ne répond plus : on prend ce qu'on a
      live.ear.stop();
    },
    onPanResponderTerminate: () => close(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  if (!ok) return null;
  return (
    <>
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: bar, backgroundColor: 'rgb(9,14,38)', opacity: dark.interpolate({ inputRange: [0, 1], outputRange: [0, 0.94] }) }} />
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: bar - 4, alignItems: 'center' }}>
        {note ? <Bubble text={t(`vc_${note}`)} onPress={() => setNote(null)} /> : null}
        <View
          {...pan.panHandlers} accessible accessibilityRole="button" accessibilityLabel={t('vc_label')}
          style={[{ width: 170, height: 76 }, WEB ? { touchAction: 'none', userSelect: 'none', cursor: 'pointer' } : null]}
        />
      </View>
    </>
  );
}

function Bubble({ text, onPress }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => { ease(v, 1, 220); }, [v]);
  return (
    <Animated.View style={{ marginBottom: 12, maxWidth: 290, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }}>
      <Pressable onPress={onPress} style={{ backgroundColor: '#fff', borderRadius: 20, paddingVertical: 12, paddingHorizontal: 16 }}>
        <Text style={{ color: '#1a1a2e', fontSize: 15, fontWeight: '700', textAlign: 'center' }}>{text}</Text>
      </Pressable>
      <View style={{ alignSelf: 'center', width: 0, height: 0, borderLeftWidth: 9, borderRightWidth: 9, borderTopWidth: 10, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: '#fff', marginTop: -1 }} />
    </Animated.View>
  );
}
