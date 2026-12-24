import { useState, useRef, useEffect } from 'react';
import { View, Text, Pressable, Animated, Easing, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useT } from '../i18n';
import { COLORS } from '../theme';
import { Button } from '../ui';
import { BouncyIcon, EntranceView } from './quizJuice';
import { fxTap, fxImpact } from '../onboardingFx';

// Textes trilingues locaux. Les règles des duels (mêmes mots, 7 jours, meilleur score)
// doivent rester alignées avec routes/mobile/social.js.
const L = {
  en: {
    me_t: 'Your profile', me_b: 'Your own space, to see how far you’ve come.',
    me: ['The words you know and your quizzes', 'The trophies you win', 'Your settings'],
    duels_tab: 'Duels',
    duels_t: 'Play with friends', duels_b: 'It’s more fun with others: challenge someone on the same words.',
    duels: ['Pick a friend or another player', 'Each plays when they like, within 7 days', 'The best score wins!'],
    next: 'Next', got: 'Let’s go!',
  },
  fr: {
    me_t: 'Ton profil', me_b: 'Ton espace à toi, pour voir tes progrès.',
    me: ['Les mots que tu connais et tes quiz', 'Les trophées que tu gagnes', 'Tes réglages'],
    duels_tab: 'Duels',
    duels_t: 'Joue avec tes amis', duels_b: 'À plusieurs, c’est plus drôle : défie quelqu’un sur les mêmes mots.',
    duels: ['Choisis un ami ou un autre joueur', 'Chacun joue quand il veut, sous 7 jours', 'Le meilleur score gagne !'],
    next: 'Suivant', got: 'C’est parti !',
  },
  zh: {
    me_t: '你的主页', me_b: '你的专属空间，看看自己进步了多少。',
    me: ['你掌握的词和做过的测验', '你赢得的奖杯', '你的设置'],
    duels_tab: '对战',
    duels_t: '和朋友一起玩', duels_b: '一起学更有趣：用同样的词向别人发起挑战。',
    duels: ['选择好友或其他玩家', '7 天内，各自随时作答', '得分高的人获胜！'],
    next: '下一步', got: '开始吧！',
  },
};

// Anneau pulsé autour de la cible.
function Pulse({ style }) {
  const p = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(p, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [p]);
  return (
    <Animated.View pointerEvents="none" style={[style, {
      borderWidth: 3, borderColor: '#fff',
      opacity: p.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }),
      transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] }) }],
    }]} />
  );
}

// Fin d'onboarding : deux bulles qui présentent le profil (icône compte, en haut à droite)
// puis les duels (dernier onglet). Démontées une fois finies → un rejeu repart de la 1re.
export default function Coachmarks({ visible, onDone }) {
  return visible ? <Tour onDone={onDone} /> : null;
}

function Tour({ onDone }) {
  const { lang } = useT();
  const s = L[lang] || L.en;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [step, setStep] = useState(0);

  // Voile en fondu, puis chaque bulle « pousse » depuis sa cible.
  const veil = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;
  const leaving = useRef(false);
  useEffect(() => {
    Animated.timing(veil, { toValue: 1, duration: 260, useNativeDriver: true }).start();
  }, []);
  useEffect(() => {
    leaving.current = false;
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, friction: 7, tension: 75, delay: step ? 0 : 180, useNativeDriver: true }).start();
  }, [step]);

  // Centres réels des cibles : avatar du Header (marge 16 + 30/2) ; dernier des 5 onglets
  // de la TabBar (marge 6, hauteur 52).
  const bottomPad = insets.bottom > 0 ? insets.bottom + 6 : 12;
  const tabRight = 6 + (width - 12) / 10;
  const steps = [
    {
      up: true, icon: 'person', tint: '#e8f0ff', color: COLORS.jiayou, title: s.me_t, body: s.me_b,
      rows: [['stats-chart', s.me[0]], ['trophy', s.me[1]], ['settings', s.me[2]]],
      spot: { top: insets.top + 9, right: 7, width: 48, height: 48, borderRadius: 24 },
      box: { top: insets.top + 66 }, arrowRight: 31 - 22,
    },
    {
      up: false, icon: 'game-controller', label: s.duels_tab, tint: '#ffe8d9', color: '#e8590c', title: s.duels_t, body: s.duels_b,
      rows: [['people', s.duels[0]], ['time', s.duels[1]], ['trophy', s.duels[2]]],
      spot: { bottom: bottomPad - 3, right: tabRight - 32, width: 64, height: 58, borderRadius: 18 },
      box: { bottom: bottomPad + 68 }, arrowRight: tabRight - 22,
    },
  ];
  const cur = steps[step];
  const last = step === steps.length - 1;

  function next() {
    if (leaving.current) return;
    leaving.current = true;
    if (last) fxImpact(); else fxTap();
    const out = { toValue: 0, duration: 150, easing: Easing.in(Easing.quad), useNativeDriver: true };
    if (last) Animated.parallel([Animated.timing(pop, out), Animated.timing(veil, { ...out, duration: 220 })]).start(onDone);
    else Animated.timing(pop, out).start(() => setStep(step + 1));
  }

  const arrowBase = { width: 0, height: 0, borderLeftWidth: 12, borderRightWidth: 12, borderLeftColor: 'transparent', borderRightColor: 'transparent', alignSelf: 'flex-end', marginRight: cur.arrowRight };
  const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 };
  const spot = { position: 'absolute', ...cur.spot };

  return (
    <View style={fill}>
      <Animated.View style={[fill, { opacity: veil }]}>
        <Pressable onPress={next} style={[fill, { backgroundColor: 'rgba(10,14,34,0.68)' }]} />
      </Animated.View>

      {/* La cible, redessinée en clair au-dessus du voile. */}
      <Animated.View key={`spot${step}`} pointerEvents="none" style={[fill, { opacity: pop.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }) }]}>
        <Pulse style={spot} />
        <View style={[spot, { backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', gap: 3 }]}>
          <Ionicons name={cur.icon} size={cur.label ? 22 : 26} color={cur.color} />
          {cur.label ? <Text allowFontScaling={false} style={{ fontSize: 10.5, fontWeight: '700', color: cur.color }}>{cur.label}</Text> : null}
        </View>
      </Animated.View>

      {/* Bulle. Pas d'elevation : sur Android elle dessine un contour gris pendant le fondu. */}
      <Animated.View
        key={`card${step}`}
        pointerEvents="box-none"
        style={[{ position: 'absolute', left: 10, right: 10, ...cur.box }, {
          alignItems: 'flex-end',
          opacity: pop.interpolate({ inputRange: [0, 0.6], outputRange: [0, 1], extrapolate: 'clamp' }),
          transform: [
            { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [cur.up ? -26 : 26, 0] }) },
            { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
          ],
        }]}
      >
        {cur.up ? <View style={{ ...arrowBase, marginBottom: -4, borderBottomWidth: 15, borderBottomColor: cur.tint }} /> : null}
        <View style={{ width: '100%', maxWidth: 380, backgroundColor: '#fff', borderRadius: 22, overflow: 'hidden' }}>
          <View style={{ backgroundColor: cur.tint, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 16 }}>
            <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
              <BouncyIcon name={cur.icon} size={28} color={cur.color} delay={step ? 120 : 320} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 20, fontWeight: '900', color: '#1a1a2e', letterSpacing: -0.3 }}>{cur.title}</Text>
              <Text style={{ fontSize: 14.5, lineHeight: 20, color: '#4b5565', fontWeight: '500', marginTop: 3 }}>{cur.body}</Text>
            </View>
          </View>

          <View style={{ paddingHorizontal: 18, paddingTop: 16, gap: 11 }}>
            {cur.rows.map(([icon, text], i) => (
              <EntranceView key={text} delay={(step ? 200 : 400) + i * 110} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: cur.tint, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={icon} size={17} color={cur.color} />
                </View>
                <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: '#1a1a2e' }}>{text}</Text>
              </EntranceView>
            ))}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 18 }}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {steps.map((_, i) => (
                <View key={i} style={{ width: i === step ? 18 : 7, height: 7, borderRadius: 4, backgroundColor: i === step ? COLORS.jiayou : '#d7def0' }} />
              ))}
            </View>
            <Button title={last ? s.got : s.next} iconRight={last ? 'rocket' : 'arrow-forward'} onPress={next} />
          </View>
        </View>
        {cur.up ? null : <View style={{ ...arrowBase, marginTop: -4, borderTopWidth: 15, borderTopColor: '#fff' }} />}
      </Animated.View>
    </View>
  );
}
