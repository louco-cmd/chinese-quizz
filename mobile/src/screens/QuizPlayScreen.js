import { useEffect, useState, useRef, useCallback } from 'react';
import { View, Text, Pressable, ActivityIndicator, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ErrorRetry } from '../components/ErrorRetry';
import { getMe, getQuizPlayWords, saveQuiz, saveTaskResult } from '../api';
import { useT } from '../i18n';
import useAndroidBack from '../useAndroidBack';
import { Button } from '../ui';
import { COLORS, TAB_CLEARANCE } from '../theme';
import CatLoader from '../components/CatLoader';
import NotifAsk from '../components/NotifAsk';
import PlayBoard from '../components/quiz/PlayBoard';
import WarmUp, { WarmUpOffer } from '../components/quiz/WarmUp';
import { WARM_MIN, warmupWords, warmupRounds, orderAfterWarmup } from '../quizWarmup';
import { isZhLearning } from '../langs';
import { registerPositiveMoment } from '../reviewPrompt';
import Feet from '../components/Feet';
import { EntranceView, CountUp, ScoreBar, Confetti } from '../components/quizJuice';

const infoLabel = (hsk, levels) => {
  let h;
  if (!hsk || hsk === 'all') h = 'all HSK';
  else if (hsk.includes('-')) { const [a, b] = hsk.split('-'); h = b === '7' ? `HSK ${a}–6 + Street` : `HSK ${a}–${b}`; }
  else h = `HSK ${hsk}`;
  const n = (levels || []).length;
  return n ? `${h} • ${n} level${n > 1 ? 's' : ''}` : `${h} • all levels`;
};

export default function QuizPlayScreen({ config, onExit, onComplete, hideTopBar = false }) {
  const { t: tr } = useT();
  // Retour Android → quitter le quiz (revenir à la liste), pas fermer l'app.
  useAndroidBack(() => { onExit(); return true; }, true, [onExit]);
  const { type, count, hsk, levels, ids, packId, lessonId, title } = config;
  const [learningLang, setLearningLang] = useState('zh');
  const [nativeLang, setNativeLang] = useState('en'); // langue de base (réponse en mode lecture)
  const [words, setWords] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notEnough, setNotEnough] = useState(false); // pas assez de mots → empty state dédié

  const [ended, setEnded] = useState(false);
  const [coins, setCoins] = useState(0);
  const results = useRef([]);
  const correctRef = useRef(0);
  const [run, setRun] = useState(0); // remonte le plateau à chaque nouvelle partie

  // Échauffement facultatif sur les mots fragiles du tirage : null | { step: 'offer' | 'play', rounds }
  const [warm, setWarm] = useState(null);

  // Les résultats suivent l'ordre des mots : toujours poser les deux ensemble.
  const deal = (ws) => {
    setWords(ws);
    results.current = ws.map((w) => ({ mot_id: w.id, correct: null, bonus: 0, pinyin: w.pinyin }));
  };

  const load = useCallback(async () => {
    setLoading(true); setError(''); setNotEnough(false);
    try {
      const [me, d] = await Promise.all([getMe().catch(() => ({})), getQuizPlayWords({ type, count, hsk, levels, ids, packId })]);
      if (me.learning_lang) setLearningLang(me.learning_lang);
      if (me.native_lang) setNativeLang(me.native_lang);
      const ws = d.words || [];
      if (!ws.length) { setNotEnough(true); setWords(null); return; }
      deal(ws);
      // Pas dans l'onboarding (onComplete) : le parcours y est déjà guidé.
      const fragile = onComplete ? [] : warmupWords(ws);
      setWarm(fragile.length >= WARM_MIN ? { step: 'offer', rounds: warmupRounds(fragile) } : null);
      setRun((n) => n + 1);
    } catch (e) {
      // Le backend renvoie le code brut 'not_enough_words' (400) → empty state dédié.
      if (e?.message === 'not_enough_words') { setNotEnough(true); setWords(null); }
      else setError(e.message || tr('qp_could_not_start'));
    } finally {
      setLoading(false);
    }
  }, [type, count, hsk, levels]);

  useEffect(() => { load(); }, [load]);

  // Relance un quiz complet : réinitialise score/progression avant de recharger
  // (sinon `ended` reste vrai et l'écran de résultats ne bouge pas).
  function restart() {
    setEnded(false);
    setCoins(0);
    correctRef.current = 0;
    load();
  }

  const isZh = isZhLearning(learningLang);
  const nativeIsZh = isZhLearning(nativeLang);
  // Pinyin/reading (réponse = pinyin) uniquement pour un cours de chinois.
  const isPinyin = isZh && (type === 'pinyin' || type === 'reading');
  // Cours non-zh, mode LECTURE : on montre le mot appris et on répond la TRAD (base).
  const readingBase = !isZh && type === 'reading';
  // Nature de la réponse : pinyin | base (trad native) | term (mot appris/hanzi).
  const answerKind = isPinyin ? 'pinyin' : readingBase ? 'base' : 'term';
  // Script de la réponse : hanzi (champ unique, exact) si on répond en chinois —
  // terme chinois (cours zh, type caractère) OU trad de base chinoise (apprenant
  // en/fr depuis le chinois, mode lecture). Sinon lettres (pinyin ou mot latin).
  const answerIsHanzi = answerKind === 'base' ? nativeIsZh : (answerKind === 'term' ? isZh : false);
  async function finish(right) {
    const ws = words;
    correctRef.current = right;
    setEnded(true);
    let earned = 0;
    try {
      const d = await saveQuiz({
        score: correctRef.current,
        total_questions: ws.length,
        quiz_type: type,
        results: results.current,
      });
      earned = d.coins_earned || 0;
      setCoins(earned);
    } catch { /* garde le score affiché même si la sauvegarde échoue */ }
    // Si c'est une task d'un prof, on remonte le résultat (compteur côté prof) + les
    // coins gagnés (le prof en touche la moitié, cf. /tasks/:id/result).
    if (lessonId) { try { await saveTaskResult(lessonId, correctRef.current, ws.length, earned); } catch { /* noop */ } }
    // Quiz réussi → éventuelle demande d'avis (cf. reviewPrompt.js). Pas pendant
    // l'onboarding (onComplete) : trop tôt pour avoir un avis.
    if (!onComplete) registerPositiveMoment({ scoreRatio: ws.length ? correctRef.current / ws.length : 0 });
    // Onboarding : notifie la fin APRÈS le calcul des coins (sinon prime = 0).
    if (onComplete && !completedRef.current) {
      completedRef.current = true;
      onComplete({ coins: earned, correct: correctRef.current, total: ws.length });
    }
  }

  // Mode enchaîné (onboarding) : à la fin du quiz, on NE montre PAS l'écran de
  // résultats natif ; on notifie le parent (après calcul des coins) qui enchaîne
  // sa propre page de fin. L'appel se fait dans finish(), pas sur `ended`, car les
  // coins sont calculés de façon asynchrone APRÈS setEnded(true).
  const completedRef = useRef(false);

  // ── Rendu ──
  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8f9fa' }}>
        <CatLoader size={110} />
      </View>
    );
  }
  // Pas assez de mots pour ces réglages → empty state clair + retour (au lieu du
  // code brut "not_enough_words").
  if (notEnough) {
    return (
      <View style={{ flex: 1, backgroundColor: '#f8f9fa' }}>
        {!hideTopBar && <TopBar onExit={onExit} />}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
          <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: '#e8f0ff', alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
            <Ionicons name="book-outline" size={38} color={COLORS.jiayou} />
          </View>
          <Text style={{ fontSize: 19, fontWeight: '800', color: '#1a1a2e', textAlign: 'center' }}>{tr('qp_not_enough_title')}</Text>
          <Text style={{ fontSize: 14.5, color: COLORS.muted, textAlign: 'center', marginTop: 8, lineHeight: 21, maxWidth: 320 }}>{tr('qp_not_enough')}</Text>
          <Button onPress={onExit} icon="arrow-back" title={tr('qp_not_enough_back')} style={{ marginTop: 26, paddingHorizontal: 40, alignSelf: 'center' }} />
        </View>
      </View>
    );
  }
  if (error) {
    return (
      <View style={{ flex: 1, backgroundColor: '#f8f9fa' }}>
        {!hideTopBar && <TopBar onExit={onExit} />}
        <ErrorRetry error={error} onRetry={load} />
      </View>
    );
  }

  if (ended) {
    // En mode enchaîné, l'écran de résultats est remplacé par la page du parent.
    if (onComplete) {
      return (
        <View style={{ flex: 1, backgroundColor: '#f8f9fa', alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={COLORS.jiayou} />
        </View>
      );
    }
    const total = words.length;
    const right = correctRef.current;
    const pct = total > 0 ? Math.round((right / total) * 100) : 0;
    const missed = words.filter((_, i) => results.current[i]?.correct === false);
    const motivation = pct >= 80 ? tr('qp_motiv_80')
      : pct >= 60 ? tr('qp_motiv_60')
      : pct >= 40 ? tr('qp_motiv_40')
      : tr('qp_motiv_0');
    const great = pct >= 80;
    return (
      <View style={{ flex: 1, backgroundColor: '#f8f9fa' }}>
        {!hideTopBar && <TopBar onExit={onExit} />}
        {/* Contenu centré verticalement, sans carte */}
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingTop: 24, paddingBottom: TAB_CLEARANCE }}>
          <EntranceView style={{ width: '100%', maxWidth: 420, alignItems: 'center' }}>
            <CountUp to={right} style={{ fontSize: 52, fontWeight: '900', color: '#1a1a2e' }} format={(n) => `${n}/${total}`} />
            <Text style={{ fontSize: 16, color: COLORS.jiayou, fontWeight: '700', marginTop: 4 }}>{pct}% {tr('qp_pct_correct')}</Text>
            <View style={{ width: '100%', marginTop: 18 }}><ScoreBar ratio={pct / 100} color={great ? COLORS.success : COLORS.jiayou} /></View>
            <Text style={{ fontSize: 15, color: COLORS.muted, textAlign: 'center', marginTop: 18 }}>{motivation}</Text>
            {coins > 0 && (
              <View style={{ alignItems: 'center', marginTop: 24 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <CountUp to={coins} format={(n) => `+${n}`} style={{ color: '#b8860b', fontWeight: '900', fontSize: 40 }} />
                  <Feet size={46} style={{ transform: [{ translateY: 0 }] }} />
                </View>
                <Text style={{ fontSize: 14, color: COLORS.muted, fontWeight: '600', marginTop: 6 }}>{tr('qp_feet_earned')}</Text>
              </View>
            )}
            {/* Mots ratés : une ligne qui défile sur toute la largeur de l'écran. */}
            {missed.length ? (
              <EntranceView delay={350} style={{ alignSelf: 'stretch', marginHorizontal: -32, marginTop: 24 }}>
                <Text style={{ fontSize: 13.5, fontWeight: '700', color: COLORS.muted, marginBottom: 10, textAlign: 'center' }}>{tr('qp_to_review')}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: 8, paddingHorizontal: 32 }}>
                  {missed.map((x) => (
                    <View key={`${x.id}:${x.meaning_id ?? ''}`} style={{ flexDirection: 'row', alignItems: 'baseline', gap: 7, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e3e8f7', borderRadius: 999, paddingVertical: 8, paddingHorizontal: 15 }}>
                      <Text style={{ fontSize: 16, fontWeight: '700', color: '#1a1a2e' }}>{x.chinese}</Text>
                      {isZh && x.pinyin ? <Text style={{ fontSize: 14, fontWeight: '500', color: COLORS.muted }}>{x.pinyin}</Text> : null}
                    </View>
                  ))}
                </ScrollView>
              </EntranceView>
            ) : null}
            <NotifAsk where="quiz" style={{ marginTop: 26 }} />
            {/* Boutons empilés */}
            <View style={{ width: '100%', marginTop: 36 }}>
              <Button title={tr('qp_new_quiz')} onPress={restart} fullWidth style={{ justifyContent: 'center', paddingVertical: 15 }} />
              <Button title={tr('qp_continue_later')} variant="secondary" onPress={onExit} fullWidth style={{ justifyContent: 'center', marginTop: 12 }} textStyle={{ color: COLORS.muted }} />
            </View>
          </EntranceView>
        </ScrollView>
        {/* Confettis AU-DESSUS du contenu (overlay, ne bloque pas les taps) */}
        {great && <Confetti />}
      </View>
    );
  }

  if (warm) {
    return (
      <View style={{ flex: 1, backgroundColor: '#f8f9fa' }}>
        {!hideTopBar && <TopBar onExit={onExit} />}
        {warm.step === 'offer' ? (
          <WarmUpOffer
            count={warm.rounds.reduce((n, r) => n + r.length, 0)}
            onWarmUp={() => setWarm({ ...warm, step: 'play' })}
            onStart={() => setWarm(null)}
          />
        ) : (
          <WarmUp
            rounds={warm.rounds}
            mode={!isPinyin ? 'term' : type === 'reading' ? 'reading' : 'pinyin'}
            onDone={() => { deal(orderAfterWarmup(words, warm.rounds)); setWarm(null); }}
          />
        )}
      </View>
    );
  }

  // Question unifiée : une consigne (muted) + le mot demandé sur sa propre ligne.
  // Le mode `reading` (zh ET non-zh) MONTRE le mot appris (hanzi / terme latin) et
  // demande la « lecture » : pinyin en chinois, traduction native en non-zh. Les
  // autres modes montrent la traduction native et demandent le mot appris.
  const showsTerm = type === 'reading';
  const promptLine = isPinyin
    ? (showsTerm ? tr('qp_how_reading_line') : tr('qp_how_pinyin_line'))
    : readingBase ? tr('qp_how_read_word_line')
    : isZh ? tr('qp_how_chinese_line') : tr('qp_how_word_line');
  return (
    <View style={{ flex: 1, backgroundColor: '#f8f9fa' }}>
      {!hideTopBar && <TopBar onExit={onExit} />}
      <PlayBoard
        key={run}
        words={words}
        type={type}
        kind={answerKind}
        hanzi={answerIsHanzi}
        showTerm={showsTerm}
        promptLine={promptLine}
        learningLang={learningLang}
        footer={packId ? (title || tr('qp_pack')) : lessonId ? (title || tr('qp_lesson')) : onComplete ? null : ids ? tr('qz_your_difficulties') : infoLabel(hsk, levels)}
        onAnswer={(i, ok) => { results.current[i].correct = ok; }}
        onFinish={finish}
      />
    </View>
  );
}

function TopBar({ onExit }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderColor: '#f0f0f0' }}>
      <Pressable onPress={onExit} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Ionicons name="chevron-back" size={22} color={COLORS.jiayou} />
        <Text style={{ color: COLORS.jiayou, fontWeight: '600' }}>Quiz</Text>
      </Pressable>
    </View>
  );
}
