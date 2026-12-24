import { useEffect, useRef } from 'react';
import { View, Text, Pressable, Animated } from 'react-native';
import { speak, stop } from '../tts';
import { ttsFor } from '../langs';
import { fxTap } from '../onboardingFx';

// Les mots du pack de démarrage en tuiles colorées : elles arrivent une par une, un tap
// les fait rebondir et prononce le mot. Pas d'elevation : elle dessine un contour gris
// sur Android pendant un fondu d'opacité.
const TINTS = [
  { bg: '#ffe8d9', fg: '#d9480f' },
  { bg: '#dbe7ff', fg: '#1c4fd6' },
  { bg: '#d9f5e3', fg: '#1b7f45' },
  { bg: '#fff0c2', fg: '#946200' },
  { bg: '#f1e2ff', fg: '#7a35c4' },
];

export const tintOf = (i) => TINTS[(i + Math.floor(i / 5) * 2) % TINTS.length]; // 2e rangée décalée

function Tile({ word, index, zh, onPress }) {
  const enter = useRef(new Animated.Value(0)).current;
  const tap = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(enter, { toValue: 1, friction: 5, tension: 110, delay: 260 + index * 60, useNativeDriver: true }).start();
  }, []);
  const tint = tintOf(index);
  const press = () => {
    tap.setValue(1);
    Animated.spring(tap, { toValue: 0, friction: 3.5, tension: 130, useNativeDriver: true }).start();
    onPress(word);
  };
  return (
    <Animated.View
      style={{
        width: zh ? '18%' : undefined,
        opacity: enter.interpolate({ inputRange: [0, 0.5], outputRange: [0, 1], extrapolate: 'clamp' }),
        transform: [{ scale: Animated.multiply(
          enter.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }),
          tap.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] }),
        ) }],
      }}
    >
      <Pressable accessibilityRole="button" onPress={press} style={{ backgroundColor: tint.bg, borderRadius: 16, paddingVertical: 10, paddingHorizontal: zh ? 2 : 14, alignItems: 'center' }}>
        <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: zh ? 21 : 16, fontWeight: '800', color: tint.fg }}>{word.chinese}</Text>
        {zh ? <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: 10.5, fontWeight: '600', color: tint.fg, opacity: 0.75, marginTop: 2 }}>{word.pinyin}</Text> : null}
      </Pressable>
    </Animated.View>
  );
}

export default function StarterWords({ words, lang }) {
  useEffect(() => () => { stop(); }, []);
  const say = (w) => { fxTap(); speak(w.chinese, ttsFor(lang))?.catch?.(() => {}); };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
      {words.map((w, i) => <Tile key={`${w.id}:${w.meaning_id}`} word={w} index={i} zh={lang === 'zh'} onPress={say} />)}
    </View>
  );
}
