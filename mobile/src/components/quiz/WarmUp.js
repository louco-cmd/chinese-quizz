import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, Animated, Easing } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../../ui';
import { useT } from '../../i18n';
import { COLORS } from '../../theme';
import { shuffle } from '../../quizWarmup';
import { feedbackSuccess, feedbackError } from '../../quizFeedback';
import { QuizProgressBar, EntranceView } from '../quizJuice';

// Proposition avant le quiz : s'échauffer, ou commencer directement.
export function WarmUpOffer({ count, onWarmUp, onStart }) {
  const { t } = useT();
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
      <EntranceView style={{ width: '100%', maxWidth: 380, alignItems: 'center' }}>
        <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: '#fff3e0', alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
          <Ionicons name="flame" size={40} color="#ff922b" />
        </View>
        <Text style={{ fontSize: 22, fontWeight: '800', color: '#1a1a2e', textAlign: 'center' }}>{t('wu_title')}</Text>
        <Text style={{ fontSize: 15, lineHeight: 22, color: COLORS.muted, textAlign: 'center', marginTop: 8 }}>{t('wu_sub').replace('{n}', count)}</Text>
        <Button title={t('wu_go')} onPress={onWarmUp} fullWidth size="lg" style={{ marginTop: 30 }} />
        <Button title={t('wu_direct')} variant="secondary" onPress={onStart} fullWidth size="lg" style={{ marginTop: 12 }} />
      </EntranceView>
    </ScrollView>
  );
}

const LOOK = {
  idle: { bg: '#fff', border: '#e3e8f7', fg: '#1a1a2e' },
  sel: { bg: '#e8f0ff', border: COLORS.jiayou, fg: COLORS.jiayou },
  good: { bg: '#e6f6ec', border: COLORS.success, fg: '#146c43' },
  bad: { bg: '#fff0f0', border: COLORS.danger, fg: COLORS.danger },
};
const isHan = (s) => /[㐀-鿿]/.test(s);
const fontFor = (s) => (isHan(s) ? (s.length > 5 ? 19 : s.length > 3 ? 23 : 27) : s.length > 26 ? 13 : s.length > 14 ? 15 : 17);

function Tile({ main, sub, state, delay, onPress }) {
  const enter = useRef(new Animated.Value(0)).current;
  const bump = useRef(new Animated.Value(1)).current;
  const shake = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.spring(enter, { toValue: 1, friction: 8, tension: 90, delay, useNativeDriver: true }).start(); }, []);
  useEffect(() => {
    if (state === 'sel') Animated.spring(bump, { toValue: 1.04, friction: 5, tension: 160, useNativeDriver: true }).start();
    else if (state === 'good') {
      Animated.sequence([
        Animated.spring(bump, { toValue: 1.08, speed: 40, bounciness: 10, useNativeDriver: true }),
        Animated.timing(enter, { toValue: 0, duration: 220, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]).start();
    } else Animated.spring(bump, { toValue: 1, friction: 6, tension: 140, useNativeDriver: true }).start();
    if (state === 'bad') {
      shake.setValue(0);
      Animated.sequence([7, -7, 5, -3, 0].map((x) => Animated.timing(shake, { toValue: x, duration: 55, easing: Easing.linear, useNativeDriver: true }))).start();
    }
  }, [state]);
  const c = LOOK[state];
  return (
    <Animated.View style={{ height: 78, opacity: enter, transform: [{ translateX: shake }, { scale: Animated.multiply(bump, enter.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] })) }] }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={sub ? `${main} ${sub}` : main}
        accessibilityState={{ selected: state === 'sel', disabled: state === 'good' }}
        disabled={state === 'good'}
        onPress={onPress}
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 18, borderWidth: 2, paddingHorizontal: 8, backgroundColor: c.bg, borderColor: c.border }}
      >
        <Text numberOfLines={isHan(main) ? 1 : 3} style={{ fontSize: fontFor(main), fontWeight: '700', color: c.fg, textAlign: 'center' }}>{main}</Text>
        {sub ? <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '500', color: state === 'idle' ? COLORS.muted : c.fg, marginTop: 1 }}>{sub}</Text> : null}
      </Pressable>
    </Animated.View>
  );
}

// Une manche : deux colonnes, on touche un mot puis sa paire (dans n'importe quel sens).
function Round({ words, left, right, onPair, onDone }) {
  const cols = useMemo(() => {
    const l = words.map((_, i) => i);
    let r = shuffle(l);
    for (let k = 0; k < 20 && r.filter((x, i) => x === l[i]).length > 1; k++) r = shuffle(l);
    return [l, r];
  }, []);
  const [state, setState] = useState({});
  const live = useRef({}); // lu par les taps : toujours à jour, même en touchant vite
  const sel = useRef(null);
  const found = useRef(0);
  const timers = useRef([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const put = (patch) => { live.current = { ...live.current, ...patch }; setState(live.current); };

  function tap(side, i) {
    const key = `${side}${i}`;
    if (['good', 'bad'].includes(live.current[key])) return;
    const s = sel.current;
    if (!s || s.side === side) {
      const same = s?.i === i;
      sel.current = same ? null : { side, i, key };
      put({ ...(s ? { [s.key]: 'idle' } : null), [key]: same ? 'idle' : 'sel' });
      return;
    }
    sel.current = null;
    const a = words[s.i]; const b = words[i];
    // Même texte affiché d'un côté : les deux réponses sont justes.
    const ok = s.i === i || left(a).main === left(b).main || right(a).main === right(b).main;
    if (ok) {
      feedbackSuccess(false);
      put({ [s.key]: 'good', [key]: 'good' });
      found.current += 1;
      onPair();
      if (found.current === words.length) timers.current.push(setTimeout(onDone, 650));
    } else {
      feedbackError();
      put({ [s.key]: 'bad', [key]: 'bad' });
      timers.current.push(setTimeout(() => put({ [s.key]: 'idle', [key]: 'idle' }), 480));
    }
  }

  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      {cols.map((order, side) => (
        <View key={side} style={{ flex: 1, gap: 12 }}>
          {order.map((i, row) => (
            <Tile key={i} {...(side ? right : left)(words[i])} state={state[`${side}${i}`] || 'idle'} delay={row * 45 + side * 60} onPress={() => tap(side, i)} />
          ))}
        </View>
      ))}
    </View>
  );
}

// mode : 'pinyin' (caractère + pinyin ↔ sens) · 'reading' (caractère ↔ pinyin, la réponse
// attendue au quiz) · 'term' (mot seul ↔ sens : caractères, et cours non chinois).
export default function WarmUp({ rounds, mode, onDone }) {
  const { t } = useT();
  const total = rounds.reduce((n, r) => n + r.length, 0);
  const [n, setN] = useState(0);
  const [ready, setReady] = useState(false);
  const found = useRef(0);
  const bar = useRef(new Animated.Value(0)).current;
  const end = useRef(onDone);
  end.current = onDone;
  useEffect(() => {
    if (!ready) return undefined;
    const id = setTimeout(() => end.current(), 1100);
    return () => clearTimeout(id);
  }, [ready]);

  const left = (w) => ({ main: w.chinese, sub: mode === 'pinyin' ? w.pinyin : null });
  const right = (w) => ({ main: mode === 'reading' && w.pinyin ? w.pinyin : w.english });
  const onPair = () => {
    found.current += 1;
    Animated.timing(bar, { toValue: found.current / total, duration: 350, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  };

  if (ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <EntranceView style={{ alignItems: 'center' }}>
          <Ionicons name="checkmark-circle" size={72} color={COLORS.success} />
          <Text style={{ fontSize: 22, fontWeight: '800', color: '#1a1a2e', marginTop: 12 }}>{t('wu_ready')}</Text>
        </EntranceView>
      </View>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <QuizProgressBar progressW={bar.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] })} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', padding: 16, paddingBottom: 32 }}>
        <View style={{ width: '100%', maxWidth: 480, flexGrow: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 30 }}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: COLORS.muted }}>{n + 1}/{rounds.length}</Text>
            <Pressable accessibilityRole="button" onPress={() => end.current()} hitSlop={12}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: COLORS.jiayou }}>{t('wu_skip')}</Text>
            </Pressable>
          </View>
          <Text style={{ fontSize: 20, fontWeight: '800', color: '#1a1a2e', textAlign: 'center', marginTop: 14, marginBottom: 22 }}>{t('wu_prompt')}</Text>
          <Round key={n} words={rounds[n]} left={left} right={right} onPair={onPair} onDone={() => (n + 1 < rounds.length ? setN(n + 1) : setReady(true))} />
        </View>
      </ScrollView>
    </View>
  );
}
