import { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useT } from '../i18n';
import { COLORS } from '../theme';

// Libellés trilingues locaux (pas la peine de polluer le gros dict i18n pour 4 clés).
const L = {
  en: {
    stats: 'Here you follow your learning statistics.',
    duels: 'Here you find your friends and challenge them in duels.',
    next: 'Next',
    got: 'Got it',
  },
  fr: {
    stats: 'Ici tu suis tes statistiques d\u2019apprentissage.',
    duels: 'Ici tu retrouves tes amis et les défies en duel.',
    next: 'Suivant',
    got: 'Compris',
  },
  zh: {
    stats: '在这里查看你的学习统计。',
    duels: '在这里找到好友并发起对战。',
    next: '下一步',
    got: '知道了',
  },
};

// Petit triangle (flèche) pointant vers la cible, posé sur la bulle.
function Arrow({ dir }) {
  const base = { width: 0, height: 0, borderLeftWidth: 9, borderRightWidth: 9, borderLeftColor: 'transparent', borderRightColor: 'transparent' };
  if (dir === 'up') {
    return <View style={{ ...base, borderBottomWidth: 10, borderBottomColor: '#1a1a2e', alignSelf: 'flex-end', marginRight: 22 }} />;
  }
  return <View style={{ ...base, borderTopWidth: 10, borderTopColor: '#1a1a2e', alignSelf: 'flex-end', marginRight: 22 }} />;
}

// Coachmarks post-onboarding : deux bulles séquentielles avec flèche, pointant
// vers l'icône compte (stats, en haut à droite) puis l'onglet Duels (en bas à droite).
// Tap n'importe où = étape suivante / fermeture.
export default function Coachmarks({ visible, onDone }) {
  const { lang } = useT();
  const s = L[lang] || L.en;
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  if (!visible) return null;

  const tabBarH = 60 + (insets.bottom > 0 ? insets.bottom + 6 : 12);
  const steps = [
    { text: s.stats, dir: 'up', box: { position: 'absolute', top: insets.top + 54, right: 12, left: 60 } },
    { text: s.duels, dir: 'down', box: { position: 'absolute', bottom: tabBarH + 10, right: 12, left: 60 } },
  ];
  const cur = steps[step];
  const last = step === steps.length - 1;
  const next = () => { if (last) onDone(); else setStep(step + 1); };

  const bubble = (
    <View style={{ backgroundColor: '#1a1a2e', borderRadius: 16, padding: 16 }}>
      <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600', lineHeight: 21 }}>{cur.text}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
        <View style={{ flexDirection: 'row', gap: 5 }}>
          {steps.map((_, i) => (
            <View key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: i === step ? '#fff' : 'rgba(255,255,255,0.35)' }} />
          ))}
        </View>
        <Pressable onPress={next} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.jiayou, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 16 }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13.5 }}>{last ? s.got : s.next}</Text>
          <Ionicons name={last ? 'checkmark' : 'arrow-forward'} size={14} color="#fff" />
        </Pressable>
      </View>
    </View>
  );

  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      {/* Voile sombre : tap = étape suivante. */}
      <Pressable onPress={next} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)' }} />
      <View style={cur.box} pointerEvents="box-none">
        {cur.dir === 'up' ? <><Arrow dir="up" />{bubble}</> : <>{bubble}<Arrow dir="down" /></>}
      </View>
    </View>
  );
}
