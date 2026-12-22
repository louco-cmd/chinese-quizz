import { useState, useEffect, useRef } from 'react';
import { View, Text, TextInput, Pressable, ActivityIndicator, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Popup from '../../ui/Popup';
import SegmentedPicker from '../settings/SegmentedPicker';
import WordCountSlider from '../quiz/WordCountSlider';
import { COLORS } from '../../theme';
import { useT } from '../../i18n';
import { searchDuelPlayers, createDuel, getRecentOpponents } from '../../api';
import Feet from '../Feet';

function Label({ children }) {
  return (
    <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>
      {children}
    </Text>
  );
}

function StepBtn({ icon, onPress }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: '#f1f3f5', alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={22} color={COLORS.jiayou} />
    </Pressable>
  );
}

// Popup "Start a duel" : recherche d'adversaire + type + nombre de mots + mise.
// `presetOpponent` = { id, name } pour pré-remplir (défi depuis la liste des rivaux).
export default function StartDuelPopup({ visible, presetOpponent, onClose, onCreated }) {
  const { t } = useT();
  const [opponent, setOpponent] = useState(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [recent, setRecent] = useState([]); // adversaires déjà affrontés
  const [searching, setSearching] = useState(false);
  const [duelType, setDuelType] = useState('classic');
  const [wordCount, setWordCount] = useState(20);
  const [quizType, setQuizType] = useState('pinyin'); // pinyin | reading | character
  const [bet, setBet] = useState('0');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const debounce = useRef(null);

  useEffect(() => {
    if (visible) {
      setOpponent(presetOpponent || null);
      setQuery('');
      setResults([]);
      setDuelType('classic');
      setWordCount(20);
      setQuizType('pinyin');
      setBet('0');
      setError('');
      // Charge les adversaires précédents (suggestions).
      getRecentOpponents().then((d) => setRecent(d.players || [])).catch(() => setRecent([]));
    }
  }, [visible, presetOpponent]);

  // Recherche débouncée
  useEffect(() => {
    if (!query.trim() || opponent) { setResults([]); return; }
    setSearching(true);
    clearTimeout(debounce.current);
    debounce.current = setTimeout(async () => {
      try {
        const d = await searchDuelPlayers(query.trim());
        setResults(d.players || []);
      } catch { setResults([]); } finally { setSearching(false); }
    }, 300);
    return () => clearTimeout(debounce.current);
  }, [query, opponent]);

  async function create() {
    if (!opponent) return setError(t('du_pick_opponent'));
    setCreating(true);
    setError('');
    try {
      await createDuel({
        opponent_id: opponent.id,
        duel_type: duelType,
        word_count: wordCount,
        quiz_type: quizType,
        bet_amount: Math.max(0, parseInt(bet, 10) || 0),
      });
      onCreated?.();
      onClose();
    } catch (e) {
      // Limite atteinte → le paywall global (Modal) s'affiche déjà. On ferme cette
      // popup pour ne PAS empiler deux Modals (sinon le scroll de la page reste
      // bloqué après fermeture, bug natif des Modals empilés).
      if (e?.data?.upgradeRequired) { onClose(); return; }
      setError(e.message || t('du_could_not_create'));
    } finally {
      setCreating(false);
    }
  }

  return (
    <Popup visible={visible} onClose={onClose} maxWidth={420} scroll={false}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <Text style={{ fontSize: 17, fontWeight: '700', color: '#1a1a2e' }}>
          {t('du_challenge')} {opponent ? opponent.name : t('du_a_player')}
        </Text>
        <Pressable onPress={onClose} hitSlop={10}><Ionicons name="close" size={22} color={COLORS.muted} /></Pressable>
      </View>

      {/* Adversaire */}
      <Label>{t('du_opponent')}</Label>
      {opponent ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#e8f0ff', borderRadius: 12, padding: 12, marginBottom: 16 }}>
          <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: COLORS.jiayou, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>{opponent.name.charAt(0).toUpperCase()}</Text>
          </View>
          <Text style={{ flex: 1, fontWeight: '600', color: '#1a1a2e' }}>{opponent.name}</Text>
          <Pressable onPress={() => setOpponent(null)} hitSlop={8}><Ionicons name="close-circle" size={20} color={COLORS.muted} /></Pressable>
        </View>
      ) : (
        <View style={{ marginBottom: 16 }}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('du_search_player')}
            placeholderTextColor="#adb5bd"
            autoCapitalize="none"
            style={{ backgroundColor: '#f8f9fa', borderWidth: 1, borderColor: '#e3e8f7', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, fontSize: 15, color: '#1a1a2e' }}
          />
          {searching ? <ActivityIndicator style={{ marginTop: 8 }} color={COLORS.jiayou} /> : null}
          {results.map((p, i) => (
            <Pressable
              key={p.id}
              onPress={() => { setOpponent(p); setResults([]); setQuery(''); }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: i === results.length - 1 ? 0 : 1, borderColor: '#f5f5f5' }}
            >
              <Ionicons name="person-circle-outline" size={26} color={COLORS.muted} />
              <Text style={{ fontSize: 15, color: '#1a1a2e' }}>{p.name}</Text>
            </Pressable>
          ))}

          {/* Adversaires précédents : tags directement sous le champ (sans titre). */}
          {!query.trim() && !searching && recent.length > 0 ? (
            <View style={{ marginTop: 8 }}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingRight: 4 }}
              >
                {recent.map((p) => (
                  <Pressable
                    key={p.id}
                    onPress={() => { setOpponent(p); setResults([]); setQuery(''); }}
                    style={{
                      flexDirection: 'row', alignItems: 'center', gap: 7,
                      backgroundColor: '#f0f5ff',
                      borderWidth: 1, borderColor: '#dbe4f7', borderRadius: 999,
                      paddingVertical: 7, paddingHorizontal: 12,
                    }}
                  >
                    <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: COLORS.jiayou, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ color: '#fff', fontWeight: '700', fontSize: 11 }}>{(p.name || '?').charAt(0).toUpperCase()}</Text>
                    </View>
                    <Text style={{ fontSize: 14, color: '#1a1a2e', fontWeight: '500' }} numberOfLines={1}>{p.name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}
        </View>
      )}

      {/* Type de duel */}
      <Label>{t('du_duel_type')}</Label>
      <View style={{ marginBottom: 16 }}>
        <SegmentedPicker
          value={duelType}
          onChange={setDuelType}
          options={[
            { value: 'classic', label: t('du_random'), sub: t('du_random_sub') },
            { value: 'match_aa', label: t('du_aa'), sub: t('du_aa_sub') },
          ]}
        />
      </View>

      {/* Nombre de mots : slider compact 10→50 (max 50 en duel). */}
      <Label>{t('du_word_count')}</Label>
      <View style={{ marginBottom: 16 }}>
        <WordCountSlider value={wordCount} onChange={setWordCount} stops={[10, 15, 20, 25, 30, 35, 40, 45, 50]} />
      </View>

      {/* Mode (pinyin trad→pinyin / reading hanzi→pinyin / caractères trad→hanzi) */}
      <Label>{t('du_mode')}</Label>
      <View style={{ marginBottom: 16 }}>
        <SegmentedPicker
          value={quizType}
          onChange={setQuizType}
          options={[
            { value: 'pinyin', label: t('qz_pinyin') },
            { value: 'reading', label: t('qz_reading') },
            { value: 'character', label: t('qz_characters') },
          ]}
        />
      </View>

      {/* Mise : (-) [champ] (icône) (+) */}
      <Label>{t('du_bet')}</Label>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 }}>
        <StepBtn icon="remove" onPress={() => setBet(String(Math.max(0, (parseInt(bet, 10) || 0) - 5)))} />
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#f8f9fa', borderWidth: 1, borderColor: '#e3e8f7', borderRadius: 12, paddingHorizontal: 14 }}>
          <TextInput
            value={bet}
            onChangeText={(v) => setBet(v.replace(/[^0-9]/g, ''))}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor="#adb5bd"
            style={{ flex: 1, paddingVertical: 12, fontSize: 16, fontWeight: '700', color: '#1a1a2e', textAlign: 'center' }}
          />
          <Feet size={18} style={{ marginLeft: 6, transform: [{ translateY: 0 }] }} />
        </View>
        <StepBtn icon="add" onPress={() => setBet(String((parseInt(bet, 10) || 0) + 5))} />
      </View>

      {error ? <Text style={{ color: COLORS.danger, fontSize: 13, marginBottom: 12, fontWeight: '600' }}>{error}</Text> : null}

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: '#f1f3f5', borderRadius: 999, paddingVertical: 13, alignItems: 'center' }}>
          <Text style={{ color: COLORS.muted, fontWeight: '700' }}>{t('common_cancel')}</Text>
        </Pressable>
        <Pressable onPress={create} disabled={creating} style={{ flex: 1, backgroundColor: COLORS.jiayou, borderRadius: 999, paddingVertical: 13, alignItems: 'center' }}>
          {creating ? <ActivityIndicator color="#fff" size="small" /> : <Text style={{ color: '#fff', fontWeight: '700' }}>{t('du_create')}</Text>}
        </Pressable>
      </View>
    </Popup>
  );
}
