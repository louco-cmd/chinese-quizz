import { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, Animated, Easing, Keyboard, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../../ui';
import { useT } from '../../i18n';
import { COLORS, SHADOW_CARD_FLAT } from '../../theme';
import { plain, answerSenses, senseTokens, matchSense, pinyinLetterCounts } from '../../quizAnswers';
import { feedbackSuccess, feedbackError, feedbackNudge } from '../../quizFeedback';
import RevealAnswerCard from '../RevealAnswerCard';
import { QuizProgressBar, EntranceView } from '../quizJuice';

// Plateau de jeu commun aux quiz et aux duels : enchaîne les questions, corrige, anime.
// Le parent garde les résultats (onAnswer), l'avancement (onProgress) et la fin (onFinish).
//
// Règle d'or : le CLAVIER NE BOUGE PAS d'une question à l'autre. Les champs restent donc
// montés et éditables ; pendant une animation on ignore la frappe (`lock`), sans jamais
// passer `editable` à false, qui fermerait le clavier.
const GREEN = COLORS.success;
const SPARKS = ['#f7c948', '#4c6ef5', '#51cf66', '#ff6b6b', '#cc5de8', '#ff922b', '#20c997', '#f7c948', '#4c6ef5', '#ff6b6b'];

const spring = (v, toValue, o) => Animated.spring(v, { toValue, useNativeDriver: true, ...o });
const timing = (v, toValue, duration, easing = Easing.out(Easing.quad)) => Animated.timing(v, { toValue, duration, easing, useNativeDriver: true });

// Compteur qui fait un petit bond quand il change.
function Counter({ icon, color, value }) {
  const v = useRef(new Animated.Value(0)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    v.setValue(1);
    spring(v, 0, { friction: 4, tension: 120 }).start();
  }, [value]);
  return (
    <Animated.View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] }) }] }}>
      <Ionicons name={icon} size={18} color={color} />
      <Text style={{ fontWeight: '800', fontSize: 15, color: '#1a1a2e' }}>{value}</Text>
    </Animated.View>
  );
}

// Série en cours. Toujours montée (opacité) : son apparition ne décale rien.
function Streak({ value, label }) {
  const v = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(value); // garde le dernier chiffre pendant la sortie
  useEffect(() => {
    if (value >= 2) { setShown(value); v.setValue(0.6); spring(v, 1, { friction: 4, tension: 130 }).start(); }
    else timing(v, 0, 160).start();
  }, [value]);
  return (
    <Animated.View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#fff3e0', borderRadius: 999, paddingHorizontal: 11, paddingVertical: 4, opacity: v, transform: [{ scale: v }] }}>
      <Text style={{ fontSize: 13 }}>🔥</Text>
      <Text style={{ color: '#c2410c', fontWeight: '800', fontSize: 13 }}>{shown} {label}</Text>
    </Animated.View>
  );
}

// Gerbe d'étincelles derrière les cases, sur une réponse juste du premier coup.
function Sparks({ v }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: '50%', top: 44 }}>
      {SPARKS.map((color, i) => {
        const a = (i / SPARKS.length) * Math.PI * 2 + 0.3;
        const r = i % 2 ? 105 : 78;
        return (
          <Animated.View key={i} style={{
            position: 'absolute', left: -4, top: -4, width: 8, height: 8, borderRadius: 4, backgroundColor: color,
            opacity: v.interpolate({ inputRange: [0, 0.05, 0.6, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(a) * r * 1.35] }) },
              { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(a) * r * 0.75] }) },
              { scale: v.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.4, 1.1, 0.5] }) },
            ],
          }} />
        );
      })}
    </View>
  );
}

// Compte à rebours sous la réponse (mode lecture) : toucher = continuer, maintenir = pause.
function NextTimer({ ms, onDone }) {
  const { t } = useT();
  const p = useRef(new Animated.Value(0)).current;
  const at = useRef(0);        // avancement au moment de la pause
  const pressedAt = useRef(0);
  const done = useRef(false);
  const [paused, setPaused] = useState(false);
  const end = () => { if (!done.current) { done.current = true; onDone(); } };
  const run = () => Animated.timing(p, { toValue: 1, duration: ms * (1 - at.current), easing: Easing.linear, useNativeDriver: false })
    .start(({ finished }) => { if (finished) end(); });
  useEffect(() => { run(); return () => { done.current = true; p.stopAnimation(); }; }, []);
  const hold = () => { pressedAt.current = Date.now(); setPaused(true); p.stopAnimation((x) => { at.current = x; }); };
  const release = () => { setPaused(false); if (Date.now() - pressedAt.current < 260) end(); else run(); };
  return (
    <Pressable onPressIn={hold} onPressOut={release} style={{ marginTop: -6, marginBottom: 14, paddingVertical: 8 }}>
      <View style={{ height: 6, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.08)', overflow: 'hidden' }}>
        <Animated.View style={{ height: '100%', borderRadius: 999, backgroundColor: paused ? COLORS.mutedLight : GREEN, width: p.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
      </View>
      <Text style={{ fontSize: 12, color: COLORS.muted, textAlign: 'center', marginTop: 6 }}>{paused ? t('qp_paused_hold') : t('qp_tap_or_hold')}</Text>
    </Pressable>
  );
}

export default function PlayBoard({ words, type, kind, hanzi, showTerm, promptLine, learningLang, footer, onAnswer, onProgress, onFinish }) {
  const { t } = useT();
  const [idx, setIdx] = useState(0);
  const [inputs, setInputs] = useState(() => blanks(words[0]));
  const [phase, setPhase] = useState('ask'); // ask | wrong (secousse) | copy (réponse montrée) | right | read (juste, on lit la traduction) | missed
  const [solved, setSolved] = useState(null); // réponse avec ses tons, affichée dans les cases
  const [focus, setFocus] = useState(0);
  const [score, setScore] = useState({ right: 0, wrong: 0, streak: 0 });

  const typed = useRef(inputs);
  const lock = useRef(false);
  const fields = useRef([]);
  const scroll = useRef(null);
  const timers = useRef([]);
  const last = useRef(null); // fin en attente : jouée même si l'écran se ferme entre-temps
  const cb = useRef({});
  cb.current = { onAnswer, onProgress, onFinish };

  // Valeurs animées
  const page = useRef(new Animated.Value(1)).current;      // 0 : à droite · 1 : en place · 2 : sorti à gauche
  const shake = useRef(new Animated.Value(0)).current;
  const wave = useRef(new Animated.Value(0)).current;
  const sparks = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;
  const bar = useRef(new Animated.Value(0)).current;
  const ready = useRef(new Animated.Value(0)).current;

  const w = words[idx];
  const senses = answerSenses(w, kind);
  const tokens = hanzi ? [] : senseTokens(senses[0]);

  function blanks(word) {
    const n = hanzi ? 1 : senseTokens(answerSenses(word, kind)[0]).length || 1;
    return Array(n).fill('');
  }
  const write = (next) => { typed.current = next; setInputs(next); };
  const later = (ms, fn) => timers.current.push(setTimeout(fn, ms));
  const focusOn = (i) => fields.current[i]?.focus?.();
  const toEnd = (ms) => later(ms, () => scroll.current?.scrollToEnd({ animated: true }));

  useEffect(() => {
    later(120, () => focusOn(0));
    return () => { timers.current.forEach(clearTimeout); last.current?.(); };
  }, []);

  // Edge-to-edge (Expo 57) : Android ne redimensionne plus la vue sous le clavier → on
  // réserve sa hauteur en bas pour que les cases et le bouton restent visibles.
  const [kb, setKb] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const a = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => { setKb(e?.endCoordinates?.height || 0); toEnd(60); });
    const b = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setKb(0));
    return () => { a.remove(); b.remove(); };
  }, []);
  useEffect(() => { if (kb > 0 && phase !== 'ask') toEnd(80); }, [phase]);

  // Toutes les cases remplies → le bouton se gonfle légèrement : « c'est prêt ».
  const target = (i) => plain(tokens[i]).length;
  const full = inputs.every((s, i) => (hanzi ? s.trim() : plain(s).length >= target(i)));
  useEffect(() => { spring(ready, full && phase === 'ask' ? 1 : 0, { friction: 5, tension: 120 }).start(); }, [full, phase]);

  const jolt = (force) => {
    shake.setValue(0);
    Animated.sequence([force, -force, force * 0.6, -force * 0.3, 0].map((x) => timing(shake, x, 55, Easing.linear))).start();
  };

  function next() {
    const n = idx + 1;
    if (n >= words.length) { const end = last.current; last.current = null; end?.(); return; }
    lock.current = true;
    timing(page, 2, 150, Easing.in(Easing.quad)).start(() => {
      focusOn(0); // AVANT de changer les cases : la case active peut disparaître
      setIdx(n); write(blanks(words[n])); setPhase('ask'); setSolved(null);
      wave.setValue(0); page.setValue(0);
      lock.current = false;
      spring(page, 1, { friction: 9, tension: 85 }).start();
    });
  }

  // Question terminée : la barre avance, puis on passe à la suite.
  function settle(s, ms) {
    lock.current = true;
    Animated.timing(bar, { toValue: (idx + 1) / words.length, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    if (idx === words.length - 1) last.current = () => cb.current.onFinish(s.right);
    if (ms != null) later(ms, next);
  }

  function win(sense) {
    const firstTry = phase === 'ask';
    let s = score;
    if (firstTry) {
      s = { right: score.right + 1, wrong: score.wrong, streak: score.streak + 1 };
      setScore(s);
      cb.current.onAnswer(idx, true);
      cb.current.onProgress?.({ answered: idx + 1, right: s.right });
      sparks.setValue(0); timing(sparks, 1, 620, Easing.out(Easing.cubic)).start();
      pop.setValue(0);
      Animated.sequence([timing(pop, 1, 120), spring(pop, 0, { friction: 4, tension: 110 })]).start();
    }
    feedbackSuccess(firstTry && s.streak >= 3 && (s.streak === 3 || s.streak % 5 === 0));
    // Le pinyin tapé sans tons se transforme en pinyin accentué.
    const toks = senseTokens(sense);
    if (kind === 'pinyin' && toks.length === typed.current.length) setSolved(toks);
    const read = type === 'reading' && firstTry;
    setPhase(read ? 'read' : 'right');
    wave.setValue(0); timing(wave, 1, 460 + typed.current.length * 40, Easing.linear).start();
    settle(s, read ? null : firstTry ? 900 : 700); // lecture : c'est NextTimer qui enchaîne
  }

  function lose(gaveUp) {
    if (gaveUp) feedbackNudge(); else { feedbackError(); jolt(1); }
    if (phase === 'copy') { // 2e erreur : on montre la réponse dans les cases et on avance
      if (tokens.length === typed.current.length) setSolved(tokens);
      setPhase('missed');
      settle(score, 1300);
      return;
    }
    const s = { ...score, wrong: score.wrong + 1, streak: 0 };
    setScore(s);
    cb.current.onAnswer(idx, false);
    cb.current.onProgress?.({ answered: idx + 1, right: s.right });
    lock.current = true;
    setPhase('wrong');
    // Le temps de voir son erreur, puis la réponse. Les syllabes justes restent.
    later(gaveUp ? 0 : 420, () => {
      const kept = typed.current.map((x, i) => (!hanzi && plain(x) && plain(x) === plain(tokens[i]) ? x : ''));
      write(kept); setPhase('copy');
      lock.current = false;
      focusOn(Math.max(0, kept.findIndex((x) => !x)));
    });
  }

  function submit(fromKeyboard) {
    if (lock.current) return;
    const cur = typed.current;
    const hole = cur.findIndex((x) => !x.trim());
    const empty = cur.every((x) => !x.trim());
    // Touche « OK » avec une case vide : on y va, ce n'est pas une erreur.
    if (fromKeyboard && hole >= 0) { focusOn(hole); if (empty) { jolt(0.35); feedbackNudge(); } return; }
    if (empty && phase === 'copy') { settle(score, 0); return; }
    const sense = matchSense(w, kind, hanzi, cur.join(''));
    if (sense) win(sense); else lose(empty);
  }

  function change(i, raw) {
    if (lock.current) return;
    const next = [...typed.current];
    if (hanzi) next[0] = raw;
    else {
      const grew = raw.length > next[i].length;
      let text = raw.replace(/\s/g, '');
      let k = i;
      // Frappe rapide : le surplus d'une case pleine coule dans la suivante si elle est vide.
      while (grew && k < next.length - 1 && !next[k + 1] && plain(text).length > target(k)) {
        let cut = text.length;
        while (plain(text.slice(0, cut)).length > target(k)) cut -= 1;
        next[k] = text.slice(0, cut); text = text.slice(cut); k += 1;
      }
      next[k] = text;
      const jump = grew && k < next.length - 1 && text && (plain(text).length >= target(k) || /\s$/.test(raw));
      const to = jump ? k + 1 : k;
      if (to !== i) focusOn(to);
    }
    write(next);
    // En recopie, plus d'enjeu : juste → on enchaîne sans demander de valider. (Pas au 1er
    // essai : l'absence de validation révélerait que la réponse est fausse.)
    if (phase === 'copy') { const sense = matchSense(w, kind, hanzi, next.join('')); if (sense) win(sense); }
  }

  const prompt = (showTerm ? w.chinese : w.english) || '';
  const len = prompt.length;
  const promptSize = showTerm && /[㐀-鿿]/.test(prompt) ? (len > 6 ? 32 : len > 3 ? 40 : 48) : (len > 28 ? 22 : len > 18 ? 26 : 32);
  const counts = hanzi && kind === 'term' ? pinyinLetterCounts(w.pinyin) : [];
  const empty = inputs.every((x) => !x.trim());
  const good = phase === 'right' || phase === 'read';
  const busy = good || phase === 'missed' || phase === 'wrong';
  const hint = [
    counts.length ? `${t('qp_pinyin_len')}: ${counts.join(' · ')}` : null,
    senses.length > 1 ? `${senses.length} ${t('qp_answers_possible')}` : null,
  ].filter(Boolean).join('   ·   ');

  // Entrée par la droite, sortie par la gauche. Pas d'elevation dessous (contour gris Android).
  const slide = {
    opacity: page.interpolate({ inputRange: [0, 0.7, 1, 2], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' }),
    transform: [{ translateX: page.interpolate({ inputRange: [0, 1, 2], outputRange: [44, 0, -36] }) }],
  };
  const caseW = (i) => Math.max(68, target(i) * 14 + 26);
  const box = (i) => {
    const bad = phase === 'wrong';
    const active = focus === i && !busy;
    return {
      textAlign: 'center', fontWeight: '700', borderWidth: 2, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 8,
      color: good ? '#146c43' : bad ? COLORS.danger : '#1a1a2e',
      backgroundColor: good ? '#e6f6ec' : bad ? '#fff0f0' : active ? '#fff' : '#f6f8fc',
      borderColor: good ? GREEN : bad ? COLORS.danger : active ? COLORS.jiayou : '#e3e8f7',
      ...(hanzi ? { minWidth: 240, width: '100%', fontSize: 24 } : { minWidth: caseW(i), fontSize: 20, ...(Platform.OS === 'web' ? { width: caseW(i) } : null) }), // web : un input a une largeur par défaut
    };
  };
  const hop = (i) => {
    const a = Math.min(0.6, i * 0.12);
    return wave.interpolate({ inputRange: [a, a + 0.15, a + 0.4], outputRange: [0, -9, 0], extrapolate: 'clamp' });
  };

  return (
    <View style={{ flex: 1 }}>
      <QuizProgressBar progressW={bar.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] })} />
      <ScrollView ref={scroll} contentContainerStyle={{ padding: 16, paddingBottom: 24 + kb, alignItems: 'center' }} keyboardShouldPersistTaps="handled" keyboardDismissMode="none">
        <View style={{ width: '100%', maxWidth: 560 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', height: 30 }}>
            <View style={{ flex: 1, flexDirection: 'row', gap: 14 }}>
              <Counter icon="checkmark-circle" color={GREEN} value={score.right} />
              <Counter icon="close-circle" color={COLORS.danger} value={score.wrong} />
            </View>
            <Streak value={score.streak} label={t('qp_streak')} />
            <Text style={{ flex: 1, textAlign: 'right', color: COLORS.muted, fontWeight: '700', fontSize: 14 }}>{idx + 1}/{words.length}</Text>
          </View>

          <Animated.View style={[{ alignItems: 'center', marginTop: 18, marginBottom: 22 }, slide]}>
            <Text style={{ fontSize: 16, color: COLORS.muted, textAlign: 'center' }}>{promptLine}</Text>
            <Animated.Text style={{ fontSize: promptSize, lineHeight: promptSize * 1.25, fontWeight: '800', color: '#1a1a2e', marginTop: 8, textAlign: 'center', paddingHorizontal: 12, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] }) }] }}>{prompt}</Animated.Text>
            {!showTerm && w.tr_missing ? <Text style={{ fontSize: 12, color: COLORS.muted, textAlign: 'center', marginTop: 6 }}>{t('dp_tr_fallback')}</Text> : null}
          </Animated.View>

          {phase === 'copy' || phase === 'missed' ? (
            <EntranceView key={`a${idx}`}><RevealAnswerCard word={w} learningLang={learningLang} type={type} /></EntranceView>
          ) : null}
          {phase === 'read' ? (
            <EntranceView key={`r${idx}`}>
              <RevealAnswerCard word={w} learningLang={learningLang} type={type} emphasizeTranslation success />
              <NextTimer ms={3000} onDone={next} />
            </EntranceView>
          ) : null}

          <Animated.View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 18, ...SHADOW_CARD_FLAT, transform: [{ translateX: shake.interpolate({ inputRange: [-1, 1], outputRange: [-11, 11] }) }] }}>
            <Sparks v={sparks} />
            <Animated.View style={slide}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
                {inputs.map((val, i) => (
                  <Animated.View key={i} style={{ width: hanzi ? '100%' : undefined, transform: [{ translateY: hop(i) }] }}>
                    <TextInput
                      ref={(el) => { fields.current[i] = el; }}
                      value={solved?.[i] ?? val}
                      onChangeText={(x) => change(i, x)}
                      onKeyPress={(e) => { if (e.nativeEvent.key === 'Backspace' && !typed.current[i] && i > 0 && !lock.current) focusOn(i - 1); }}
                      onSubmitEditing={() => submit(true)}
                      submitBehavior="submit"
                      onFocus={() => { setFocus(i); toEnd(120); }}
                      autoCapitalize="none"
                      autoCorrect={false}
                      placeholder={hanzi ? t('qp_write_chinese') : `${target(i) || ''}`}
                      placeholderTextColor="#b4bccb"
                      style={box(i)}
                    />
                  </Animated.View>
                ))}
              </View>
              <Text style={{ textAlign: 'center', color: COLORS.muted, fontSize: 12.5, marginTop: hint ? 10 : 0, height: hint ? 18 : 0 }}>{hint}</Text>
            </Animated.View>

            <Animated.View style={{ marginTop: 14, transform: [{ scale: ready.interpolate({ inputRange: [0, 1], outputRange: [1, 1.025] }) }] }}>
              {/* Rien d'écrit : le bouton dit ce qu'il fait vraiment (voir la réponse / passer). */}
              <Button
                onPress={() => submit(false)}
                variant={empty && !busy ? 'secondary' : 'primary'}
                icon={empty && !busy ? (phase === 'copy' ? 'arrow-forward' : 'bulb-outline') : 'send'}
                title={empty && !busy ? t(phase === 'copy' ? 'qp_skip' : 'qp_dont_know') : t('qp_submit')}
                fullWidth
                style={{ paddingVertical: 14 }}
              />
            </Animated.View>
          </Animated.View>

          {footer ? <Text style={{ color: COLORS.mutedLight, fontSize: 12, textAlign: 'center', marginTop: 14 }}>{footer}</Text> : null}
        </View>
      </ScrollView>
    </View>
  );
}
