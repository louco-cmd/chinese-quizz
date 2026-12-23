import { useEffect, useState, useRef, useCallback } from 'react';
import { View, Text, TextInput, Pressable, ActivityIndicator, ScrollView, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ErrorRetry } from '../components/ErrorRetry';
import { getMe, getDuel, submitDuelScore } from '../api';
import { useT } from '../i18n';
import useAndroidBack from '../useAndroidBack';
import { Button, Modal } from '../ui';
import { COLORS, SHADOW_CARD } from '../theme';
import CatLoader from '../components/CatLoader';
import RevealAnswerCard from '../components/RevealAnswerCard';
import { isZhLearning } from '../langs';
import { registerPositiveMoment } from '../reviewPrompt';
import { feedbackSuccess, feedbackError } from '../quizFeedback';
import Feet from '../components/Feet';
import { useQuizJuice, QuizProgressBar, StreakBadge, SuccessBurst, EntranceView, CountUp, BouncyIcon, Confetti } from '../components/quizJuice';

// Helpers identiques à quiz-play.ejs
function normalizePinyin(str) {
  // Cf. QuizPlayScreen : on compare le pinyin sur ses SEULES lettres/chiffres —
  // diacritiques, espaces et ponctuation (' - , . …) ignorés (pas de faux négatif
  // ni de case créée pour un jeton de ponctuation).
  return (str || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}
// Comparaison souple des réponses en caractères (hanzi) : lettres (CJK inclus) +
// chiffres conservés, espaces et ponctuation ignorés.
function stripPunct(str) {
  return (str || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}
function parseAnswers(str) {
  if (!str) return [];
  return str.replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '')
    .split(/[/,，、。;；]/).map((s) => s.trim().toLowerCase())
    .filter((s, i, arr) => s.length > 0 && arr.indexOf(s) === i);
}
// Lettres seules (anglais) : ponctuation (. , ' -) et espaces ignorés à la vérif.
function stripLetters(str) {
  return (str || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
}
// Sens valides d'une réponse, séparés par / → UN SEUL suffit.
// Nombre de lettres pinyin par syllabe (tons/ponctuation ignorés) → aide-mémoire
// en mode caractère : « nǐ hǎo » → [2, 3] affiché « 2 · 3 » (ne donne pas le hanzi).
function pinyinLetterCounts(pinyin) {
  if (!pinyin) return [];
  return String(pinyin)
    .replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '')
    .split('/')[0]
    .split(/\s+/)
    .map((s) => normalizePinyin(s).length)
    .filter((n) => n > 0);
}
function answerSenses(w, isPinyin) {
  if (isPinyin) {
    return (w?.pinyin || '').replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '')
      .split('/').map((s) => s.trim().toLowerCase()).filter(Boolean);
  }
  return parseAnswers(w?.chinese); // terme appris (hanzi ou mot latin)
}
// Jetons (un par mot/syllabe) du 1er sens → structure des boîtes.
function firstSenseTokens(w, isPinyin) {
  const hasContent = (tok) => (isPinyin ? normalizePinyin(tok).length > 0 : stripLetters(tok).length > 0);
  return (answerSenses(w, isPinyin)[0] || '').split(/\s+/).filter((t) => t && hasContent(t));
}
function shuffle(a) { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

// Page de duel jouée : même format que le quiz, + confirmation avant de quitter
// (le score courant est soumis comme score final — anti-triche, comme l'EJS).
export default function DuelPlayScreen({ duelId, onExit, onOpenDetail, onRematch }) {
  const { t: tr } = useT();
  const [learningLang, setLearningLang] = useState('zh');
  const [duel, setDuel] = useState(null);
  const [words, setWords] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [idx, setIdx] = useState(0);
  const [inputs, setInputs] = useState(['']);
  const [second, setSecond] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [locked, setLocked] = useState(false);

  const [result, setResult] = useState(null); // { duel_completed, you_won, ... } ou 'submitting'
  const [showLeave, setShowLeave] = useState(false);
  const submitted = useRef(false);
  const firstRef = useRef(null);
  const inputRefs = useRef([]); // un ref par syllabe (auto-avance)
  const correctRef = useRef(0);
  useEffect(() => { correctRef.current = correctCount; }, [correctCount]);

  // « Juice » visuel partagé avec le quiz (OTA-safe).
  const juice = useQuizJuice();
  const { burst, burstV, streak, setProgress, onCorrect, onWrong, popScale, shakeTx, streakScale, burstScale, progressW } = juice;
  useEffect(() => {
    const total = words?.length || 0;
    setProgress(total ? (idx + 1) / total : 0);
  }, [idx, words]); // eslint-disable-line react-hooks/exhaustive-deps

  const type = duel?.quiz_type || 'pinyin';
  const isZh = isZhLearning(learningLang);
  // Reading (zh) : on MONTRE le hanzi et on saisit le pinyin. La réponse est donc
  // du pinyin, comme le mode pinyin (seul le prompt change : hanzi au lieu de trad).
  const isReading = isZh && type === 'reading';
  const isPinyin = isZh && (type === 'pinyin' || type === 'reading');
  const isLatin = !isZh; // terme appris latin → saisie par jetons de lettres

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [me, d] = await Promise.all([getMe().catch(() => ({})), getDuel(duelId)]);
      if (me.learning_lang) setLearningLang(me.learning_lang);
      setDuel(d);
      // Duel expiré (forfait J+8) → non jouable : message clair, pas de partie.
      if (d.status === 'expired') { setWords([]); setError(tr('dp_expired')); return; }
      if (d.already_played) { setWords([]); return; } // déjà joué → écran d'attente
      const ws = shuffle(d.words || []);
      if (!ws.length) { setError(tr('dp_no_words')); return; }
      setWords(ws);
      resetQuestion(ws[0], d.quiz_type, me.learning_lang || learningLang);
    } catch (e) {
      setError(e.message || 'Could not load the duel.');
    } finally {
      setLoading(false);
    }
  }, [duelId]);

  useEffect(() => { load(); }, [load]);

  function resetQuestion(w, t = type, lp = learningLang) {
    setSecond(false); setFeedback(null); setLocked(false);
    const zh = isZhLearning(lp);
    const pin = zh && (t === 'pinyin' || t === 'reading');
    if (pin || !zh) {
      const toks = firstSenseTokens(w, pin);
      setInputs((toks.length ? toks : ['']).map(() => ''));
    } else setInputs(['']);
    setTimeout(() => firstRef.current?.focus?.(), 60);
  }

  function checkAnswer(w) {
    const senses = answerSenses(w, isPinyin);
    if (isPinyin) {
      const got = normalizePinyin(inputs.join(' '));
      return got.length > 0 && senses.some((s) => normalizePinyin(s) === got);
    }
    if (isLatin) {
      const got = stripLetters(inputs.join(''));
      return got.length > 0 && senses.some((s) => stripLetters(s) === got);
    }
    // Hanzi : comparaison souple (ponctuation/espaces ignorés).
    return senses.some((a) => stripPunct(a) === stripPunct(inputs[0]));
  }

  function advance(nextIdx) {
    if (nextIdx >= words.length) { finish(); return; }
    setIdx(nextIdx);
    resetQuestion(words[nextIdx]);
  }

  async function finish() {
    setResult('submitting');
    try {
      const r = await submitDuelScore(duelId, correctRef.current);
      submitted.current = true;
      // Duel résolu (les deux ont joué) → on récupère mise + score adverse pour
      // l'écran de résultat enrichi (le POST /submit ne les renvoie pas).
      let enriched = r;
      if (r && r.duel_completed) {
        try {
          const fresh = await getDuel(duelId);
          enriched = { ...r, bet_amount: fresh.bet_amount, opp_score: fresh.opp_score, my_score: fresh.my_score, result: fresh.result };
        } catch { /* garde la réponse minimale */ }
      }
      setResult(enriched);
      // Duel GAGNÉ = fort moment positif → éventuelle demande d'avis in-app
      // (dormant tant que le build n'embarque pas expo-store-review ; gated).
      if (r && r.duel_completed && r.you_won) {
        try { registerPositiveMoment({ scoreRatio: 1 }); } catch { /* noop */ }
      }
    } catch {
      // Le POST a pu ABOUTIR côté serveur (score commité) alors que le client a
      // coupé avant la réponse (timeout 15s / réseau lent / réveil compute). Avant
      // d'afficher l'erreur, on RE-VÉRIFIE l'état du duel : si notre score est bien
      // enregistré, on montre l'écran de résultat normal au lieu d'un faux échec.
      try {
        const d = await getDuel(duelId);
        if (d && (d.already_played || d.status === 'completed')) {
          submitted.current = true;
          const completed = d.status === 'completed';
          const won = d.result === 'won';
          setResult({
            duel_completed: completed,
            you_won: won,
            // winner_id non-null = défaite ; null = égalité (le rendu ne lit que ça).
            winner_id: completed ? (d.result === 'draw' ? null : (d.opponent_id || 1)) : null,
            bet_amount: d.bet_amount, opp_score: d.opp_score, my_score: d.my_score, result: d.result,
          });
          if (completed && won) { try { registerPositiveMoment({ scoreRatio: 1 }); } catch { /* noop */ } }
          return;
        }
      } catch { /* vérif impossible → on retombe sur l'erreur avec bouton Réessayer */ }
      setResult({ error: true });
    }
  }

  function submit() {
    if (locked) return;
    const w = words[idx];
    const ok = checkAnswer(w);
    const answer = isPinyin ? w.pinyin : w.chinese;
    const bonus = 0; // saisie structurée (un mot par champ) → une seule réponse.
    if (ok) {
      feedbackSuccess();
      onCorrect(!second); // pop + burst ✓ (+ série si trouvé du premier coup)
      if (!second) setCorrectCount((c) => c + 1 + bonus);
      setFeedback({ kind: 'success', text: tr('qp_correct') });
      setLocked(true);
      setTimeout(() => advance(idx + 1), 900);
    } else if (!second) {
      feedbackError();
      onWrong(); // secousse + série cassée
      // 1re erreur : on marque faux, on MONTRE la réponse, puis 2e chance (recopie).
      setWrongCount((c) => c + 1);
      setSecond(true);
      setFeedback({ kind: 'reveal', word: w });
      setInputs((arr) => arr.map(() => ''));
      setTimeout(() => firstRef.current?.focus?.(), 60);
    } else {
      setFeedback({ kind: 'reveal', word: w });
      setLocked(true);
      setTimeout(() => advance(idx + 1), 1300);
    }
  }

  // Sortie : si le duel est commencé et non soumis → avertir (score soumis comme final).
  const inProgress = words && words.length > 0 && !result && !submitted.current && (idx > 0 || correctCount > 0 || wrongCount > 0);
  function requestExit() {
    if (inProgress) setShowLeave(true);
    else onExit();
  }
  // Retour Android : ferme d'abord la confirmation si ouverte, sinon même flux que
  // la flèche (confirmation anti-triche si le duel est en cours).
  useAndroidBack(() => {
    if (showLeave) { setShowLeave(false); return true; }
    requestExit();
    return true;
  }, true, [showLeave, inProgress]);
  async function confirmLeave() {
    setShowLeave(false);
    if (!submitted.current) {
      try { await submitDuelScore(duelId, correctRef.current); } catch { /* on quitte quand même */ }
    }
    onExit();
  }

  // ── Rendu ──
  if (loading) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8f9fa' }}><CatLoader size={110} /></View>;
  }
  if (error) {
    return <View style={{ flex: 1, backgroundColor: '#f8f9fa' }}><TopBar onExit={onExit} /><ErrorRetry error={error} onRetry={load} /></View>;
  }

  // Déjà joué → écran d'attente
  if (duel?.already_played) {
    return (
      <View style={{ flex: 1, backgroundColor: '#f8f9fa' }}>
        <TopBar onExit={onExit} />
        <Centered>
          <Ionicons name="hourglass-outline" size={44} color={COLORS.muted} />
          <Text style={{ fontSize: 17, fontWeight: '700', color: '#1a1a2e', marginTop: 12 }}>{tr('dp_already_played')}</Text>
          <Text style={{ color: COLORS.muted, textAlign: 'center', marginTop: 6 }}>
            {tr('dp_waiting_round').replace('{name}', duel.opponent_name)}
          </Text>
          <PrimaryBtn label={tr('dp_back_to_duels')} onPress={onExit} />
        </Centered>
      </View>
    );
  }

  // Résultat / soumission
  if (result) {
    const isOutcome = result !== 'submitting' && !result.error;
    const won = isOutcome && result.duel_completed && result.you_won;
    const lost = isOutcome && result.duel_completed && !result.you_won && result.winner_id;
    const tie = isOutcome && result.duel_completed && !result.you_won && !result.winner_id;
    const accent = won ? '#f7c948' : lost ? COLORS.muted : tie ? COLORS.jiayou : COLORS.success;
    const icon = won ? 'trophy' : lost ? 'flag' : tie ? 'remove-circle' : 'checkmark-circle';
    const headline = isOutcome
      ? (result.duel_completed
        ? (won ? tr('dp_you_won') : lost ? tr('dp_you_lost') : tr('dp_tie'))
        : tr('dp_score_submitted').replace('{name}', duel.opponent_name))
      : '';
    return (
      <View style={{ flex: 1, backgroundColor: '#f8f9fa' }}>
        <TopBar onExit={onExit} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
          {result === 'submitting' ? (
            <><CatLoader size={110} /><Text style={{ color: COLORS.muted, marginTop: 12 }}>{tr('dp_submitting')}</Text></>
          ) : result.error ? (
            <>
              <Ionicons name="alert-circle" size={44} color={COLORS.danger} />
              <Text style={{ marginTop: 10, color: COLORS.muted }}>{tr('dp_could_not_submit')}</Text>
              <PrimaryBtn label={tr('common_retry')} onPress={finish} />
              <Pressable onPress={onExit} hitSlop={8} style={{ marginTop: 12 }}>
                <Text style={{ color: COLORS.muted, fontWeight: '600', fontSize: 14 }}>{tr('dp_back_to_duels')}</Text>
              </Pressable>
            </>
          ) : (() => {
            // Résultat : sans carte, centré, boutons empilés (cohérent avec le quiz).
            const completed = !!result.duel_completed;
            const bet = result.bet_amount || 0;
            const myScore = result.my_score != null ? result.my_score : correctCount;
            const showScores = completed && result.opp_score != null;
            // Argent : gagnant touche le pot (bet×2), perdant perd sa mise, nul remboursé.
            const money = !completed || bet <= 0 ? null
              : won ? { sign: '+', amount: bet * 2, color: COLORS.success, label: tr('dp_feet_won') }
              : lost ? { sign: '-', amount: bet, color: COLORS.danger, label: tr('dp_feet_lost') }
              : { refunded: true, amount: bet, color: COLORS.muted, label: tr('dp_bet_refunded') };
            return (
            <EntranceView style={{ width: '100%', maxWidth: 420, alignItems: 'center' }}>
              <BouncyIcon name={icon} size={50} color={accent} />
              <CountUp to={correctCount} style={{ fontSize: 52, fontWeight: '900', color: '#1a1a2e', marginTop: 10 }} format={(n) => `${n}/${words.length}`} />
              <Text style={{ fontSize: 17, fontWeight: '700', color: won ? '#b8860b' : '#1a1a2e', textAlign: 'center', marginTop: 8 }}>{headline}</Text>
              {showScores && (
                <Text style={{ fontSize: 14, color: COLORS.muted, marginTop: 6 }}>
                  {tr('dp_you')} {myScore}  ·  {duel.opponent_name} {result.opp_score}
                </Text>
              )}
              {money && (
                <View style={{ alignItems: 'center', marginTop: 20 }}>
                  {money.refunded ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={{ color: money.color, fontWeight: '900', fontSize: 30 }}>{money.amount}</Text>
                      <Feet size={34} style={{ transform: [{ translateY: 0 }] }} />
                    </View>
                  ) : (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={{ color: money.color, fontWeight: '900', fontSize: 34 }}>{money.sign}{money.amount}</Text>
                      <Feet size={38} style={{ transform: [{ translateY: 0 }] }} />
                    </View>
                  )}
                  <Text style={{ fontSize: 13.5, color: COLORS.muted, fontWeight: '600', marginTop: 4 }}>{money.label}</Text>
                </View>
              )}
              <View style={{ width: '100%', marginTop: 32 }}>
                {completed && onRematch && duel.opponent_id ? (
                  <Button title={tr('dp_rematch')} icon="flash" onPress={() => onRematch({ id: duel.opponent_id, name: duel.opponent_name })} fullWidth style={{ justifyContent: 'center', paddingVertical: 15 }} />
                ) : null}
                {completed && onOpenDetail ? (
                  <Button title={tr('dp_view_details')} variant="secondary" onPress={() => onOpenDetail(duelId)} fullWidth style={{ justifyContent: 'center', marginTop: 12 }} textStyle={{ color: COLORS.jiayou }} />
                ) : null}
                {completed && onRematch ? (
                  <Pressable onPress={onExit} hitSlop={8} style={{ marginTop: 16, alignSelf: 'center' }}>
                    <Text style={{ color: COLORS.muted, fontWeight: '600', fontSize: 14 }}>{tr('dp_back_to_duels')}</Text>
                  </Pressable>
                ) : (
                  <Button title={tr('dp_back_to_duels')} onPress={onExit} fullWidth style={{ justifyContent: 'center', paddingVertical: 15 }} />
                )}
              </View>
            </EntranceView>
            );
          })()}
        </View>
        {/* Confettis sur victoire (overlay au-dessus, ne bloque pas les taps) */}
        {won && <Confetti />}
      </View>
    );
  }

  const w = words[idx];
  // Question unifiée : consigne (muted) + mot demandé sur sa propre ligne.
  const promptLine = isReading
    ? tr('qp_how_reading_line')
    : isPinyin ? tr('qp_how_pinyin_line')
    : isZh ? tr('qp_how_chinese_line') : tr('qp_how_word_line');
  // Reading (zh) : on MONTRE le hanzi et on saisit le pinyin. Autres modes : on
  // affiche la traduction (langue de base) — pinyin (trad→pinyin), caractère
  // (trad→hanzi) et non-zh (trad→terme appris).
  const promptWord = isReading ? w.chinese : w.english;
  const promptLen = (promptWord || '').length;
  const promptWordSize = isReading
    ? (promptLen > 6 ? 30 : promptLen > 3 ? 36 : 40)
    : (promptLen > 28 ? 21 : promptLen > 18 ? 25 : 30);
  const fb = feedback?.kind === 'success' ? { bg: '#e8f5e9', fg: COLORS.success } : { bg: '#fff3cd', fg: '#856404' };

  // Champs à jetons : pinyin (syllabes) OU terme latin (mots). Hanzi = champ unique.
  const tokenFields = isPinyin || isLatin;
  // Mode caractère (hanzi) : décompte de lettres pinyin par syllabe (aide-mémoire).
  const pyCounts = (!tokenFields && isZh) ? pinyinLetterCounts(w.pinyin) : [];
  const senses = answerSenses(w, isPinyin);
  const primary = tokenFields ? firstSenseTokens(w, isPinyin) : [];
  const multiHint = senses.length > 1;
  const tokenTarget = (i) => (isLatin ? stripLetters(primary[i] || '').length : normalizePinyin(primary[i] || '').length);
  const typedLen = (tt) => (isLatin ? stripLetters(tt).length : (tt || '').length);

  return (
    <View style={{ flex: 1, backgroundColor: '#f8f9fa' }}>
      <TopBar onExit={requestExit} progress={`${idx + 1}/${words.length}`} label={`${tr('dp_vs')} ${duel.opponent_name}`} />
      <QuizProgressBar progressW={progressW} />
      <ScrollView contentContainerStyle={{ padding: 16, alignItems: 'center' }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 560 }}>
          <View style={{ alignItems: 'center', marginVertical: 22 }}>
            <Text style={{ fontSize: 16, color: COLORS.muted, textAlign: 'center' }}>{promptLine}</Text>
            <Animated.Text style={{ fontSize: promptWordSize, lineHeight: promptWordSize * 1.2, fontWeight: '800', color: '#1a1a2e', marginTop: 10, textAlign: 'center', paddingHorizontal: 12, transform: [{ scale: popScale }] }}>{promptWord}</Animated.Text>
            {!isReading && w.tr_missing ? (
              <Text style={{ fontSize: 12, color: COLORS.mutedLight, textAlign: 'center', marginTop: 6 }}>{tr('dp_tr_fallback')}</Text>
            ) : null}
            <StreakBadge streak={streak} streakScale={streakScale} label={tr('qp_streak')} />
          </View>

          {feedback && (
            feedback.kind === 'reveal'
              ? <RevealAnswerCard word={feedback.word} learningLang={learningLang} type={type} />
              : (
                <View style={{ backgroundColor: fb.bg, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, marginBottom: 16, alignItems: 'center' }}>
                  <Text style={{ color: fb.fg, fontWeight: '700' }}>{feedback.text}</Text>
                </View>
              )
          )}

          <Animated.View style={{ backgroundColor: '#fff', borderRadius: 16, padding: 20, ...SHADOW_CARD, transform: [{ translateX: shakeTx }] }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginBottom: multiHint ? 6 : 16 }}>
              {tokenFields ? (
                inputs.map((val, i) => {
                  const target = tokenTarget(i);
                  return (
                    <TextInput
                      key={i}
                      ref={(el) => { inputRefs.current[i] = el; if (i === 0) firstRef.current = el; }}
                      value={val}
                      onChangeText={(t) => {
                        setInputs((arr) => arr.map((x, j) => (j === i ? t : x)));
                        // Auto-avance vers le champ suivant une fois le compte de lettres atteint.
                        if (target && typedLen(t) >= target && i < inputs.length - 1) {
                          inputRefs.current[i + 1]?.focus?.();
                        }
                      }}
                      onSubmitEditing={submit} editable={!locked} autoCapitalize="none" autoCorrect={false}
                      placeholder={`${target}`} placeholderTextColor="#c4c4c4"
                      style={[syllableStyle(second), isLatin ? { minWidth: Math.max(64, target * 14 + 22) } : null]}
                    />
                  );
                })
              ) : (
                <TextInput
                  ref={firstRef} value={inputs[0]} onChangeText={(t) => setInputs([t])}
                  onSubmitEditing={submit} editable={!locked} autoCapitalize="none" autoCorrect={false}
                  placeholder={tr('qp_write_chinese')}
                  placeholderTextColor="#adb5bd" style={fullInputStyle(second)}
                />
              )}
            </View>
            {!tokenFields && isZh && pyCounts.length ? (
              <Text style={{ textAlign: 'center', color: COLORS.mutedLight, fontSize: 12.5, marginBottom: 14 }}>
                {tr('qp_pinyin_len')}: {pyCounts.join(' · ')}
              </Text>
            ) : null}
            {multiHint ? (
              <Text style={{ textAlign: 'center', color: COLORS.mutedLight, fontSize: 12, marginBottom: 14 }}>
                {`${senses.length} ${tr('qp_answers_possible')}`}
              </Text>
            ) : null}
            <Button onPress={submit} disabled={locked} icon="send" title={tr('qp_submit')} fullWidth style={{ paddingVertical: 14 }} />
          </Animated.View>

          <View style={{ alignItems: 'center', marginTop: 18 }}>
            <Text style={{ fontWeight: '700', fontSize: 16, color: '#1a1a2e' }}>✅ {correctCount}  |  ❌ {wrongCount}</Text>
            <Text style={{ color: COLORS.muted, marginTop: 4 }}>{tr('qp_question')} {idx + 1}/{words.length}</Text>
          </View>
        </View>
      </ScrollView>

      {/* Éclosion du ✓ sur une bonne réponse (overlay centré, ne bloque pas les taps) */}
      <SuccessBurst burst={burst} burstV={burstV} burstScale={burstScale} />

      {/* Avertissement anti-triche avant de quitter */}
      <Modal visible={showLeave} onClose={() => setShowLeave(false)} maxWidth={400}>
        <Text style={{ fontSize: 17, fontWeight: '700', color: '#1a1a2e', marginBottom: 8 }}>{tr('dp_leave_title')}</Text>
        <Text style={{ fontSize: 14, color: COLORS.muted, lineHeight: 20, marginBottom: 20 }}>
          {tr('dp_leave_body').replace('{score}', `${correctCount}/${words.length}`)}
        </Text>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Button title={tr('dp_keep_playing')} variant="secondary" onPress={() => setShowLeave(false)} style={{ flex: 1, justifyContent: 'center' }} textStyle={{ color: COLORS.muted }} />
          <Button title={tr('dp_leave_submit')} variant="danger" onPress={confirmLeave} style={{ flex: 1, justifyContent: 'center' }} />
        </View>
      </Modal>
    </View>
  );
}

function TopBar({ onExit, progress, label }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderColor: '#f0f0f0' }}>
      <Pressable onPress={onExit} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Ionicons name="chevron-back" size={22} color={COLORS.jiayou} />
        <Text style={{ color: COLORS.jiayou, fontWeight: '600' }}>{label || 'Duel'}</Text>
      </Pressable>
      {progress ? <Text style={{ color: COLORS.muted, fontWeight: '600' }}>{progress}</Text> : <View />}
    </View>
  );
}

function Centered({ children }) {
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>{children}</View>;
}
function PrimaryBtn({ label, onPress }) {
  return <Button title={label} onPress={onPress} style={{ marginTop: 22, borderRadius: 12, paddingHorizontal: 28, alignSelf: 'center' }} />;
}

const syllableStyle = (second) => ({
  minWidth: 64, textAlign: 'center', backgroundColor: '#f8f9fa',
  borderWidth: 2, borderColor: second ? COLORS.danger : '#e3e8f7', borderRadius: 10,
  paddingVertical: 10, paddingHorizontal: 8, fontSize: 18, fontWeight: '600', color: '#1a1a2e',
});
const fullInputStyle = (second) => ({
  minWidth: 240, width: '100%', textAlign: 'center', backgroundColor: '#f8f9fa',
  borderWidth: 2, borderColor: second ? COLORS.danger : '#e3e8f7', borderRadius: 12,
  paddingVertical: 14, paddingHorizontal: 14, fontSize: 20, fontWeight: '600', color: '#1a1a2e',
});
