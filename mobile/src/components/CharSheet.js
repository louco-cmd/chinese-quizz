import { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getCharacter } from '../api';
import { useT } from '../i18n';
import { COLORS } from '../theme';
import { Modal } from '../ui';
import useSpeak from '../useSpeak';
import { fxTap } from '../onboardingFx';
import CatLoader from './CatLoader';
import TimeMachine from './TimeMachine';
import { EntranceView } from './quizJuice';

const isHan = (s) => !!s && /^[㐀-鿿]$/.test(s);
const capital = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// Fiche d'un caractère : time machine, son, sens, étymologie, composants. Toucher un
// composant ouvre SA fiche ; la flèche revient au caractère précédent.
export default function CharSheet({ char, onClose, onOpenCredits }) {
  const { t } = useT();
  const { speaking, play } = useSpeak();
  const [path, setPath] = useState([]);
  const [info, setInfo] = useState({}); // caractère → données (null : inconnu)
  const asked = useRef(new Set());

  useEffect(() => { setPath(char ? [char] : []); }, [char]);
  const ch = path[path.length - 1];
  useEffect(() => {
    if (!ch || asked.current.has(ch)) return;
    asked.current.add(ch);
    getCharacter(ch)
      .then((d) => setInfo((m) => ({ ...m, [ch]: d.character || null })))
      .catch(() => { asked.current.delete(ch); setInfo((m) => ({ ...m, [ch]: null })); });
  }, [ch]);

  const back = () => { if (path.length > 1) { fxTap(); setPath(path.slice(0, -1)); } else onClose(); };
  const d = info[ch];
  const loading = ch && d === undefined;

  // Étymologie : la note prête à lire d'abord, sinon les données brutes.
  const e = d?.etymology;
  const picto = e?.type === 'pictophonetic' && (e.semantic || e.phonetic);
  const origin = d?.etym_note || (picto
    ? [e.semantic && `${t('co_ety_meaning')}: ${e.semantic}${e.hint ? ` (${e.hint})` : ''}`, e.phonetic && `${t('co_ety_sound')}: ${e.phonetic}`].filter(Boolean).join('\n')
    : e?.hint);
  const parts = [...new Set([d?.radical, ...(d?.components || [])].filter((c) => c && c !== ch))];
  const meaning = d?.english || '';

  return (
    <Modal visible={!!char} onClose={back} maxWidth={360} contentStyle={{ padding: 16 }}>
      {/* En-tête : retour (si on a suivi un composant) et fermer. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 36, marginBottom: 8 }}>
        {path.length > 1 ? (
          <Pressable onPress={back} hitSlop={10} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 8 }}>
            <Ionicons name="chevron-back" size={22} color={COLORS.jiayou} />
            <Text style={{ fontSize: 18, fontWeight: '700', color: COLORS.jiayou }}>{path[path.length - 2]}</Text>
          </Pressable>
        ) : <View />}
        <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#f1f3f5', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close" size={20} color={COLORS.muted} />
        </Pressable>
      </View>

      {loading ? (
        <View style={{ height: 320, alignItems: 'center', justifyContent: 'center' }}><CatLoader size={90} /></View>
      ) : ch ? (
        <EntranceView key={ch}>
          <TimeMachine
            char={ch}
            trad={d?.traditional}
            eras={d?.evolution}
            badge={d?.hsk ? (
              <View style={{ backgroundColor: 'rgba(255,255,255,0.75)', borderRadius: 999, paddingHorizontal: 11, paddingVertical: 4 }}>
                <Text style={{ color: '#1a1a2e', fontSize: 12.5, fontWeight: '700' }}>HSK {d.hsk}</Text>
              </View>
            ) : null}
          />

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 14, paddingHorizontal: 4 }}>
            <View style={{ flex: 1 }}>
              {d?.pinyin ? <Text style={{ fontSize: 16, fontWeight: '700', color: COLORS.muted }}>{d.pinyin}</Text> : null}
              <Text style={{ fontSize: meaning.length > 34 ? 17 : meaning.length > 16 ? 20 : 25, fontWeight: '800', color: d ? COLORS.jiayou : COLORS.muted, marginTop: 1 }}>
                {d ? capital(meaning) || t('co_no_translation') : t('co_char_not_registered')}
              </Text>
              {d?.english_fallback ? <Text style={{ fontSize: 12, color: COLORS.muted, marginTop: 2 }}>{t('co_en_gloss')}</Text> : null}
            </View>
            <Pressable onPress={() => play(ch, 'zh-CN', 'char')} accessibilityRole="button" style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: COLORS.jiayou, alignItems: 'center', justifyContent: 'center' }}>
              {speaking ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="volume-high" size={23} color="#fff" />}
            </Pressable>
          </View>

          {parts.length ? (
            <View style={{ marginTop: 20 }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#1a1a2e', marginBottom: 8, paddingHorizontal: 4 }}>{t('co_made_of')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {parts.map((c) => (
                  <Pressable key={c} disabled={!isHan(c)} onPress={() => { fxTap(); setPath([...path, c]); }} accessibilityRole="button"
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#f0f5ff', borderWidth: 1, borderColor: '#dbe4f7', borderRadius: 16, paddingVertical: 8, paddingHorizontal: 16 }}>
                    <Text style={{ fontSize: 26, color: '#1a1a2e', fontWeight: '600' }}>{c}</Text>
                    {isHan(c) ? <Ionicons name="chevron-forward" size={15} color={COLORS.jiayou} /> : null}
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          {origin ? (
            <View style={{ marginTop: 16, backgroundColor: '#f6f7fa', borderRadius: 18, padding: 16 }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#1a1a2e', marginBottom: 4 }}>{t('co_etymology')}</Text>
              <Text style={{ fontSize: 15, color: '#333', lineHeight: 22 }}>{origin}</Text>
            </View>
          ) : null}

          {onOpenCredits && d && (d.etym_note || parts.length) ? (
            <Pressable onPress={() => { onClose(); onOpenCredits(); }} hitSlop={6} style={{ marginTop: 16 }}>
              <Text style={{ fontSize: 11.5, color: COLORS.mutedLight, textAlign: 'center' }}>{t('co_credits_link')}</Text>
            </Pressable>
          ) : null}
        </EntranceView>
      ) : null}
    </Modal>
  );
}
