import { useState, useRef, useEffect } from 'react';
import { View, Text, Pressable, Animated, Easing, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useT } from '../i18n';
import { COLORS } from '../theme';

// Libellés trilingues locaux (inutile de polluer le gros dict i18n pour 6 clés).
const L = {
  en: { stats_t: 'Your progress', stats_b: 'Track your learning stats here.', duels_t: 'Duels', duels_b: 'Find friends and challenge them.', next: 'Next', got: 'Got it' },
  fr: { stats_t: 'Ta progression', stats_b: 'Suis tes stats d\u2019apprentissage ici.', duels_t: 'Duels', duels_b: 'Retrouve tes amis et défie-les.', next: 'Suivant', got: 'Compris' },
  zh: { stats_t: '你的进度', stats_b: '在这里查看学习统计。', duels_t: '对战', duels_b: '找到好友并发起挑战。', next: '下一步', got: '知道了' },
};

// Anneau « spotlight » pulsé posé sur la cible pour attirer le regard.
function Spotlight({ style }) {
  const p = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(p, { toValue: 1, duration: 900, easing: Easing.out(Easing.ease), useNativeDriver: true }),
      Animated.timing(p, { toValue: 0, duration: 900, easing: Easing.in(Easing.ease), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [p]);
  const scale = p.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] });
  const opacity = p.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0.35] });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', borderRadius: 999, borderWidth: 3, borderColor: '#fff', opacity, transform: [{ scale }] }, style]} />
  );
}

// Coachmarks post-onboarding : bulles séquentielles (carte blanche + flèche) qui
// pointent l'icône compte (stats, en haut à droite) puis l'onglet Duels (en bas à
// droite). Tap n'importe où = étape suivante / fermeture.
export default function Coachmarks({ visible, onDone }) {
  const { lang } = useT();
  const s = L[lang] || L.en;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [step, setStep] = useState(0);
  if (!visible) return null;

  const tabBarH = 60 + (insets.bottom > 0 ? insets.bottom + 6 : 12);
  // Cibles réelles sur la home : avatar compte (Header, padding 16 + avatar 30 →
  // centre ~31 px du bord droit) ; onglet Duels (TabBar, 5e sur 5 → centre ~width/10
  // du bord droit). On centre l'anneau sur l'icône et la flèche sous/au-dessus.
  const steps = [
    {
      icon: 'stats-chart', title: s.stats_t, body: s.stats_b, dir: 'up',
      spot: { top: insets.top + 9, right: 9, width: 44, height: 44 },
      box: { position: 'absolute', top: insets.top + 58, right: 10, left: 48 },
      arrowRight: 11,
    },
    {
      icon: 'flash', title: s.duels_t, body: s.duels_b, dir: 'down',
      spot: { bottom: insets.bottom + 18, right: Math.max(6, width / 10 - 21), width: 52, height: 52 },
      box: { position: 'absolute', bottom: tabBarH + 14, right: 10, left: 48 },
      arrowRight: 24,
    },
  ];
  const cur = steps[step];
  const last = step === steps.length - 1;
  const next = () => { if (last) onDone(); else setStep(step + 1); };

  const arrow = (dir, mr) => {
    const base = { width: 0, height: 0, borderLeftWidth: 10, borderRightWidth: 10, borderLeftColor: 'transparent', borderRightColor: 'transparent', alignSelf: 'flex-end', marginRight: mr };
    return dir === 'up'
      ? <View style={{ ...base, borderBottomWidth: 11, borderBottomColor: '#fff' }} />
      : <View style={{ ...base, borderTopWidth: 11, borderTopColor: '#fff' }} />;
  };

  const card = (
    <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 18, shadowColor: '#000', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.3, shadowRadius: 28, elevation: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.jiayouContainer, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={cur.icon} size={22} color={COLORS.jiayou} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 17, fontWeight: '900', color: '#1a1a2e' }}>{cur.title}</Text>
          <Text style={{ fontSize: 14, color: COLORS.muted, fontWeight: '500', marginTop: 2 }}>{cur.body}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {steps.map((_, i) => (
            <View key={i} style={{ width: i === step ? 18 : 7, height: 7, borderRadius: 4, backgroundColor: i === step ? COLORS.jiayou : '#d7def0' }} />
          ))}
        </View>
        <Pressable onPress={next} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: COLORS.jiayou, borderRadius: 999, paddingVertical: 9, paddingHorizontal: 18 }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>{last ? s.got : s.next}</Text>
          <Ionicons name={last ? 'checkmark' : 'arrow-forward'} size={15} color="#fff" />
        </Pressable>
      </View>
    </View>
  );

  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      {/* Voile sombre : tap = étape suivante. */}
      <Pressable onPress={next} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(10,14,34,0.62)' }} />
      <Spotlight style={cur.spot} />
      <View style={cur.box} pointerEvents="box-none">
        {cur.dir === 'up' ? <>{arrow('up', cur.arrowRight)}{card}</> : <>{card}{arrow('down', cur.arrowRight)}</>}
      </View>
    </View>
  );
}
