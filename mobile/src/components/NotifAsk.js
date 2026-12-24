import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../ui';
import { useT } from '../i18n';
import { COLORS } from '../theme';
import { askState, enablePush, snooze } from '../notifAsk';
import { pushState } from '../push';
import { fxSuccess } from '../onboardingFx';
import { EntranceView } from './quizJuice';

// Ces textes doivent rester vrais : le quiz de 20 h ne part qu'à partir de 10 mots possédés
// (cron de server.js) et plus de la moitié des nouveaux en ont moins. On promet donc un
// rappel quand on s'absente, sans heure ni nombre de mots.
const L = {
  en: {
    welcome: ['Shall we remind you to review?', 'If you’re away for a while, we’ll send a little note so your words don’t slip away.'],
    quiz: ['Want a little reminder?', 'We’ll only nudge you when you haven’t reviewed for a while.'],
    duel: ['Be the first to know', 'We’ll tell you as soon as {name} has played.'],
    open: ['Don’t lose your words', 'We’ll only nudge you when you haven’t reviewed for a while.'],
    yes: 'Yes, remind me', settings: 'Open settings', later: 'Later', on: 'All set, see you soon!',
    blocked: 'Notifications are turned off for Jiayou on your phone.',
  },
  fr: {
    welcome: ['On te rappelle de réviser ?', 'Si tu t’absentes, on t’envoie un petit mot pour ne pas oublier ce que tu as appris.'],
    quiz: ['Un petit rappel ?', 'On te fait signe seulement si tu n’as pas révisé depuis un moment.'],
    duel: ['Sois le premier au courant', 'On te prévient dès que {name} a joué.'],
    open: ['Ne perds pas tes mots', 'On te fait signe seulement si tu n’as pas révisé depuis un moment.'],
    yes: 'Oui, rappelle-moi', settings: 'Ouvrir les réglages', later: 'Plus tard', on: 'C’est noté, à bientôt !',
    blocked: 'Les notifications de Jiayou sont coupées sur ton téléphone.',
  },
  zh: {
    welcome: ['要提醒你复习吗？', '如果你有一阵没来，我们会提醒你，别忘了学过的词。'],
    quiz: ['需要提醒吗？', '只在你有一阵没复习时提醒你。'],
    duel: ['第一时间知道结果', '{name} 作答后，我们马上通知你。'],
    open: ['别忘了你的词', '只在你有一阵没复习时提醒你。'],
    yes: '好，提醒我', settings: '打开设置', later: '稍后', on: '好的，回头见！',
    blocked: '你的手机已关闭 Jiayou 的通知。',
  },
};

// Carte « active les notifications ». `where` choisit la promesse ; elle ne s'affiche que
// si c'est le moment (cf. notifAsk.js), sauf `always` (fin d'onboarding).
//   onShown(bool) : visible ou non · onDone(état) : la personne a répondu
export default function NotifAsk({ where, name = '', always = false, showLater = true, minAge, style, onShown, onDone }) {
  const { lang } = useT();
  const s = L[lang] || L.en;
  const [state, setState] = useState(null); // null | askable | blocked | on
  const [busy, setBusy] = useState(false);
  const away = useRef(false); // parti dans les réglages du téléphone

  const put = (v) => { setState(v); onShown?.(!!v); };
  useEffect(() => {
    let alive = true;
    (async () => {
      const now = always ? await pushState() : await askState({ minAge });
      if (alive && now && now !== 'unavailable') put(now === 'granted' ? 'askable' : now); // granted + always = relecture du tuto
    })();
    return () => { alive = false; };
  }, []);

  const succeed = () => { setState('on'); fxSuccess(); onDone?.('on'); };
  useEffect(() => {
    const sub = AppState.addEventListener('change', async (a) => {
      if (a !== 'active' || !away.current) return;
      away.current = false;
      if ((await pushState()) === 'granted' && (await enablePush()) === 'on') succeed();
    });
    return () => sub.remove();
  }, []);

  async function yes() {
    setBusy(true);
    const r = await enablePush();
    setBusy(false);
    if (r === 'on') succeed();
    else if (r === 'settings') away.current = true;
    else { await snooze(); put(null); onDone?.('off'); }
  }
  async function later() { await snooze(); put(null); onDone?.('later'); }

  if (!state) return null;
  const [title, body] = s[where];
  const on = state === 'on';
  return (
    <EntranceView style={[{ width: '100%', maxWidth: 420, backgroundColor: on ? '#e6f6ec' : '#eef4ff', borderRadius: 24, padding: 18 }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: on ? COLORS.success : COLORS.jiayou, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={on ? 'checkmark' : 'notifications'} size={24} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 17, fontWeight: '800', color: '#1a1a2e' }}>{on ? s.on : title}</Text>
          {on ? null : <Text style={{ fontSize: 14, lineHeight: 19, color: '#4b5565', marginTop: 3 }}>{state === 'blocked' ? s.blocked : body.replace('{name}', name)}</Text>}
        </View>
      </View>
      {on ? null : (
        <>
          <Button title={state === 'blocked' ? s.settings : s.yes} loading={busy} fullWidth onPress={yes} style={{ marginTop: 14 }} />
          {showLater ? (
            <Pressable onPress={later} hitSlop={6} accessibilityRole="button" style={{ alignSelf: 'center', paddingTop: 12 }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: COLORS.muted }}>{s.later}</Text>
            </Pressable>
          ) : null}
        </>
      )}
    </EntranceView>
  );
}
