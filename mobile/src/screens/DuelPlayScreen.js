import { useEffect, useState, useRef, useCallback } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ErrorRetry } from '../components/ErrorRetry';
import { getMe, getDuel, submitDuelScore } from '../api';
import { useT } from '../i18n';
import useAndroidBack from '../useAndroidBack';
import { Button, Modal } from '../ui';
import { COLORS } from '../theme';
import CatLoader from '../components/CatLoader';
import NotifAsk from '../components/NotifAsk';
import PlayBoard from '../components/quiz/PlayBoard';
import { isZhLearning } from '../langs';
import { registerPositiveMoment } from '../reviewPrompt';
import Feet from '../components/Feet';
import { EntranceView, CountUp, BouncyIcon, Confetti } from '../components/quizJuice';

function shuffle(a) { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

// Page de duel jouée : même format que le quiz, + confirmation avant de quitter
// (le score courant est soumis comme score final — anti-triche, comme l'EJS).
export default function DuelPlayScreen({ duelId, onExit, onOpenDetail, onRematch }) {
  const { t: tr } = useT();
  const [learningLang, setLearningLang] = useState('zh');
  const [nativeLang, setNativeLang] = useState('en');
  const [duel, setDuel] = useState(null);
  const [words, setWords] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [progress, setProgress] = useState({ answered: 0, right: 0 });

  const [result, setResult] = useState(null); // { duel_completed, you_won, ... } ou 'submitting'
  const [showLeave, setShowLeave] = useState(false);
  const submitted = useRef(false);
  const correctRef = useRef(0);

  const type = duel?.quiz_type || 'pinyin';
  const isZh = isZhLearning(learningLang);
  // Reading (zh) : on MONTRE le hanzi et on saisit le pinyin. La réponse est donc
  // du pinyin, comme le mode pinyin (seul le prompt change : hanzi au lieu de trad).
  const isReading = isZh && type === 'reading';
  const isPinyin = isZh && (type === 'pinyin' || type === 'reading');
  // Reading (autres langues) : on montre le mot appris et on répond la traduction, comme au quiz.
  const readingBase = !isZh && type === 'reading';
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [me, d] = await Promise.all([getMe().catch(() => ({})), getDuel(duelId)]);
      if (me.learning_lang) setLearningLang(me.learning_lang);
      if (me.native_lang) setNativeLang(me.native_lang);
      setDuel(d);
      // Duel expiré (forfait J+8) → non jouable : message clair, pas de partie.
      if (d.status === 'expired') { setWords([]); setError(tr('dp_expired')); return; }
      if (d.already_played) { setWords([]); return; } // déjà joué → écran d'attente
      const ws = shuffle(d.words || []);
      if (!ws.length) { setError(tr('dp_no_words')); return; }
      setWords(ws);
    } catch (e) {
      setError(e.message || 'Could not load the duel.');
    } finally {
      setLoading(false);
    }
  }, [duelId]);

  useEffect(() => { load(); }, [load]);

  async function finish() {
    if (submitted.current) return; // score déjà envoyé en quittant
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
      // Duel GAGNÉ = fort moment positif → éventuelle demande d'avis.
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

  // Sortie : si le duel est commencé et non soumis → avertir (score soumis comme final).
  const inProgress = words && words.length > 0 && !result && !submitted.current && progress.answered > 0;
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
      submitted.current = true;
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
            const myScore = result.my_score != null ? result.my_score : correctRef.current;
            const showScores = completed && result.opp_score != null;
            // Argent : gagnant touche le pot (bet×2), perdant perd sa mise, nul remboursé.
            const money = !completed || bet <= 0 ? null
              : won ? { sign: '+', amount: bet * 2, color: COLORS.success, label: tr('dp_feet_won') }
              : lost ? { sign: '-', amount: bet, color: COLORS.danger, label: tr('dp_feet_lost') }
              : { refunded: true, amount: bet, color: COLORS.muted, label: tr('dp_bet_refunded') };
            return (
            <EntranceView style={{ width: '100%', maxWidth: 420, alignItems: 'center' }}>
              <BouncyIcon name={icon} size={50} color={accent} />
              <CountUp to={correctRef.current} style={{ fontSize: 52, fontWeight: '900', color: '#1a1a2e', marginTop: 10 }} format={(n) => `${n}/${words.length}`} />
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
                      <CountUp to={money.amount} format={(n) => `${money.sign}${n}`} style={{ color: money.color, fontWeight: '900', fontSize: 34 }} />
                      <Feet size={38} style={{ transform: [{ translateY: 0 }] }} />
                    </View>
                  )}
                  <Text style={{ fontSize: 13.5, color: COLORS.muted, fontWeight: '600', marginTop: 4 }}>{money.label}</Text>
                </View>
              )}
              {completed ? null : <NotifAsk where="duel" name={duel.opponent_name} style={{ marginTop: 26 }} />}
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

  // Question unifiée : consigne (muted) + mot demandé sur sa propre ligne.
  const promptLine = isReading
    ? tr('qp_how_reading_line')
    : isPinyin ? tr('qp_how_pinyin_line')
    : readingBase ? tr('qp_how_read_word_line')
    : isZh ? tr('qp_how_chinese_line') : tr('qp_how_word_line');
  return (
    <View style={{ flex: 1, backgroundColor: '#f8f9fa' }}>
      <TopBar onExit={requestExit} label={`${tr('dp_vs')} ${duel.opponent_name}`} />
      <PlayBoard
        words={words}
        type={type}
        kind={isPinyin ? 'pinyin' : readingBase ? 'base' : 'term'}
        hanzi={readingBase ? isZhLearning(nativeLang) : isZh && !isPinyin}
        showTerm={isReading || readingBase}
        promptLine={promptLine}
        learningLang={learningLang}
        onAnswer={(_, ok) => { if (ok) correctRef.current += 1; }}
        onProgress={setProgress}
        onFinish={finish}
      />

      {/* Avertissement anti-triche avant de quitter */}
      <Modal visible={showLeave} onClose={() => setShowLeave(false)} maxWidth={400}>
        <Text style={{ fontSize: 17, fontWeight: '700', color: '#1a1a2e', marginBottom: 8 }}>{tr('dp_leave_title')}</Text>
        <Text style={{ fontSize: 14, color: COLORS.muted, lineHeight: 20, marginBottom: 20 }}>
          {tr('dp_leave_body').replace('{score}', `${progress.right}/${words.length}`)}
        </Text>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Button title={tr('dp_keep_playing')} variant="secondary" onPress={() => setShowLeave(false)} style={{ flex: 1, justifyContent: 'center' }} textStyle={{ color: COLORS.muted }} />
          <Button title={tr('dp_leave_submit')} variant="danger" onPress={confirmLeave} style={{ flex: 1, justifyContent: 'center' }} />
        </View>
      </Modal>
    </View>
  );
}

function TopBar({ onExit, label }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderColor: '#f0f0f0' }}>
      <Pressable onPress={onExit} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Ionicons name="chevron-back" size={22} color={COLORS.jiayou} />
        <Text style={{ color: COLORS.jiayou, fontWeight: '600' }}>{label || 'Duel'}</Text>
      </Pressable>
    </View>
  );
}

function Centered({ children }) {
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>{children}</View>;
}
function PrimaryBtn({ label, onPress }) {
  return <Button title={label} onPress={onPress} style={{ marginTop: 22, borderRadius: 12, paddingHorizontal: 28, alignSelf: 'center' }} />;
}
