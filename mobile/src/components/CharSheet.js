import { useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getCharacter } from '../api';
import { useT } from '../i18n';
import { COLORS } from '../theme';
import { Modal } from '../ui';
import useSpeak from '../useSpeak';
import CatLoader from './CatLoader';
import TimeMachine from './TimeMachine';
import { EntranceView } from './quizJuice';

const capital = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// Fiche d'un caractère, du plus important au moins important :
//   1. le caractère et son histoire, dans un seul encart (TimeMachine), avec la croix
//   2. le sens en titre, juste dessous, avec la prononciation
//   3. l'étymologie, simple note de lecture
export default function CharSheet({ char, onClose, onOpenCredits }) {
  const { t } = useT();
  const { speaking, play } = useSpeak();
  const [info, setInfo] = useState(undefined); // undefined : chargement · null : inconnu

  useEffect(() => {
    if (!char) return undefined;
    let alive = true;
    setInfo(undefined);
    getCharacter(char).then((r) => alive && setInfo(r.character || null)).catch(() => alive && setInfo(null));
    return () => { alive = false; };
  }, [char]);

  const d = info;
  // La note prête à lire d'abord, sinon les données brutes, sinon les composants.
  const e = d?.etymology;
  const picto = e?.type === 'pictophonetic' && (e.semantic || e.phonetic);
  const parts = [...new Set([d?.radical, ...(d?.components || [])].filter((c) => c && c !== char))];
  const origin = d?.etym_note || (picto
    ? [e.semantic && `${t('co_ety_meaning')}: ${e.semantic}${e.hint ? ` (${e.hint})` : ''}`, e.phonetic && `${t('co_ety_sound')}: ${e.phonetic}`].filter(Boolean).join(' · ')
    : e?.hint) || parts.join(' + ');
  const meaning = d ? capital(d.english || '') || t('co_no_translation') : t('co_char_not_registered');

  return (
    <Modal visible={!!char} onClose={onClose} maxWidth={360} contentStyle={{ padding: 14 }}>
      {char && info === undefined ? (
        <View style={{ height: 320, alignItems: 'center', justifyContent: 'center' }}><CatLoader size={90} /></View>
      ) : char ? (
        <EntranceView key={char}>
          <TimeMachine char={char} trad={d?.traditional} eras={d?.evolution} corner={(
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.7)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={20} color="#1a1a2e" />
            </Pressable>
          )} />

          <View style={{ marginTop: 14, paddingHorizontal: 2 }}>
            <Text style={{ fontSize: meaning.length > 40 ? 19 : meaning.length > 18 ? 23 : 28, fontWeight: '900', letterSpacing: -0.4, color: '#1a1a2e' }}>{meaning}</Text>
            {d?.english_fallback ? <Text style={{ fontSize: 12, color: COLORS.muted, marginTop: 2 }}>{t('co_en_gloss')}</Text> : null}
            <Pressable onPress={() => play(char, 'zh-CN', 'char')} hitSlop={10} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 7, marginTop: 6 }}>
              {speaking ? <ActivityIndicator size="small" color={COLORS.jiayou} /> : <Ionicons name="volume-high" size={20} color={COLORS.jiayou} />}
              <Text style={{ fontSize: 17, fontWeight: '700', color: COLORS.jiayou }}>{d?.pinyin || char}</Text>
              {d?.hsk ? <Text style={{ fontSize: 13, fontWeight: '600', color: COLORS.muted, marginLeft: 4 }}>HSK {d.hsk}</Text> : null}
            </Pressable>
          </View>

          {origin ? (
            <View style={{ marginTop: 16, paddingHorizontal: 2 }}>
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: COLORS.muted }}>{t('co_etymology')}</Text>
              <Text style={{ fontSize: 14, color: COLORS.muted, lineHeight: 20, marginTop: 2 }}>{origin}</Text>
            </View>
          ) : null}

          {onOpenCredits && origin ? (
            <Pressable onPress={() => { onClose(); onOpenCredits(); }} hitSlop={6} style={{ marginTop: 12 }}>
              <Text style={{ fontSize: 11, color: COLORS.mutedLight, paddingHorizontal: 2 }}>{t('co_credits_link')}</Text>
            </Pressable>
          ) : null}
        </EntranceView>
      ) : null}
    </Modal>
  );
}
