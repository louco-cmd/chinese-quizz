import { useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, Pressable, ActivityIndicator, ScrollView,
  KeyboardAvoidingView, Platform, Animated, Easing, useWindowDimensions, Keyboard,
  Modal as RNModal, StyleSheet,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useFonts, LaBelleAurore_400Regular } from '@expo-google-fonts/la-belle-aurore';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../ui';
import { useT } from '../i18n';
import { COLORS } from '../theme';
import Feet from '../components/Feet';
import { searchWords, captureWord, createWord, getPinyin, getTranslation, getMe } from '../api';
import { langMeta, isZhLearning } from '../langs';
import { useHomeIntro, softRise } from '../components/HomeIntro';
import CaptureFly from '../components/CaptureFly';
import { centerIn } from '../measureNode';
import { feedbackSuccess } from '../quizFeedback';

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);
const BAR_H = 62; // hauteur de la barre = diamètre du bouton rond

const titleChar = {
  fontSize: 72, fontWeight: '800', color: '#fff',
  textShadowColor: 'rgba(0,0,0,0.2)', textShadowOffset: { width: 0, height: 4 }, textShadowRadius: 15,
};

const CARD_W = 260;   // grande carte "glass" (overlay plein écran flouté)
const CARD_H = 380;    // format portrait qui incite au scroll
const CARD_GAP = 16;
const ITEM_W = CARD_W + CARD_GAP;

// Perfect match sur n'importe quel champ (chinois / anglais / pinyin sans tons)
function normPinyin(s) {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
}
function isExact(w, term) {
  const q = (term || '').trim();
  if (!q) return false;
  return (w.chinese || '') === q
    || (w.english || '').toLowerCase() === q.toLowerCase()
    || (normPinyin(q) && normPinyin(w.pinyin) === normPinyin(q));
}
// Le terme ressemble-t-il à du chinois ? (au moins un caractère CJK)
function isChinese(s) {
  return /[一-鿿]/.test(s || '');
}

export default function AddWordScreen({ onBalanceChanged, onCaptured, initialQuery = '', subtitle, helper, foundLabel, hint, onboarding = false }) {
  const { width: screenW } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [fontsLoaded] = useFonts({ LaBelleAurore_400Regular });
  const [q, setQ] = useState(initialQuery);
  const [results, setResults] = useState([]);
  const [showResults, setShowResults] = useState(false);
  const [loading, setLoading] = useState(false);
  const [captured, setCaptured] = useState({}); // id -> true | 'loading'
  const [error, setError] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  // Langues du cours : le terme appris est toujours `word.chinese`, la traduction
  // toujours `word.english`. On ne dépend plus du binaire quiz_direction.
  const [learningLang, setLearningLang] = useState('zh');
  const [nativeLang, setNativeLang] = useState('en');
  useEffect(() => {
    getMe().then((me) => {
      if (me?.learning_lang) setLearningLang(me.learning_lang);
      if (me?.native_lang) setNativeLang(me.native_lang);
    }).catch(() => {});
  }, []);
  const isZh = isZhLearning(learningLang);
  const learnMeta = langMeta(learningLang);
  const natMeta = langMeta(nativeLang);
  // Capture réussie : { word, from, to } pendant que la carte s'envole (cf. runCaptureSuccess).
  const [fly, setFly] = useState(null);
  const veil = useRef(new Animated.Value(1)).current; // opacité du calque de résultats
  const overlayRef = useRef(null);
  const overlaySize = useRef({ width: screenW, height: 0 });
  const cardRefs = useRef({});

  // Bouton loupe qui "se détache" du corps de la barre au focus (ressort organique).
  const detach = useRef(new Animated.Value(0)).current;
  // En onboarding, le bouton loupe reste « détaché » tant qu'il y a un mot pré-rempli
  // (nihao), pour garder le bouton actif sans que l'utilisateur ait à focus le champ.
  const detachOn = searchFocused || (onboarding && !!q.trim());
  useEffect(() => {
    // useNativeDriver:false : on anime aussi la largeur de la barre (layout).
    Animated.spring(detach, { toValue: detachOn ? 1 : 0, friction: 7, tension: 80, useNativeDriver: false }).start();
  }, [detachOn, detach]);

  // Popup "New word" (création / édition avant capture)
  const [editor, setEditor] = useState(null); // { chinese, pinyin, englishList, description }
  const [saving, setSaving] = useState(false);
  const [editorError, setEditorError] = useState('');
  const pinyinTouched = useRef(false); // l'utilisateur a-t-il édité le pinyin à la main ?
  const pinyinTimer = useRef(null);
  const translateTimer = useRef(null);
  const [suggested, setSuggested] = useState([]); // sens anglais proposés (gélules)

  // Auto-génère le pinyin quand le chinois change (sauf si édité manuellement).
  useEffect(() => {
    const cn = (editor?.chinese || '').trim();
    clearTimeout(pinyinTimer.current);
    if (!editor || !isZh || pinyinTouched.current || !isChinese(cn)) return;
    pinyinTimer.current = setTimeout(async () => {
      try {
        const d = await getPinyin(cn);
        if (d.pinyin) setEditor((e) => (e && !pinyinTouched.current ? { ...e, pinyin: d.pinyin } : e));
      } catch { /* silencieux */ }
    }, 350);
    return () => clearTimeout(pinyinTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor?.chinese]);

  // Suggestions de traduction (chinois→anglais via base curée + CC-CEDICT) quand
  // le chinois change → proposées en GÉLULES cliquables (pas d'auto-remplissage).
  // On découpe les sens (« ; » ou « / ») en propositions distinctes.
  useEffect(() => {
    const cn = (editor?.chinese || '').trim();
    clearTimeout(translateTimer.current);
    if (!editor || !isZh || !isChinese(cn)) { setSuggested([]); return undefined; }
    translateTimer.current = setTimeout(async () => {
      try {
        const d = await getTranslation(cn);
        const senses = (d.english || '').split(/[;/]/).map((s) => s.trim()).filter(Boolean);
        setSuggested([...new Set(senses)].slice(0, 6));
      } catch { setSuggested([]); }
    }, 450);
    return () => clearTimeout(translateTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor?.chinese]);

  // Propositions restantes = celles pas déjà dans la liste anglaise (insensible casse).
  const englishSet = new Set((editor?.englishList || []).map((s) => s.trim().toLowerCase()).filter(Boolean));
  const availableSuggestions = suggested.filter((s) => !englishSet.has(s.toLowerCase()));

  // Ajoute une proposition : remplit le 1er champ vide, sinon ajoute un champ.
  function addSuggestion(sense) {
    setEditor((e) => {
      if (!e) return e;
      const list = [...(e.englishList || [''])];
      const emptyIdx = list.findIndex((x) => !x.trim());
      if (emptyIdx >= 0) list[emptyIdx] = sense; else list.push(sense);
      return { ...e, englishList: list };
    });
  }

  // Carrousel ancré
  const scrollX = useRef(new Animated.Value(0)).current;
  const carouselRef = useRef(null);
  // Flèches de navigation (surtout utile en desktop/web : le scroll latéral n'est
  // pas intuitif à la souris). On scrolle d'une carte à gauche/droite.
  const scrollToIndex = (i) => {
    const max = results.length; // le dernier index est la carte "Create a new word"
    const clamped = Math.max(0, Math.min(i, max));
    carouselRef.current?.scrollTo({ x: clamped * ITEM_W, animated: true });
  };
  // Reflet de lumière : rejoué chaque fois que la carte centrée change. On écoute
  // scrollX (fiable web ET natif) plutôt que onMomentumScrollEnd, peu fiable sur web.
  const [activeIndex, setActiveIndex] = useState(0);
  const shine = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let last = -1;
    const id = scrollX.addListener(({ value }) => {
      const i = Math.round(value / ITEM_W);
      if (i !== last) {
        last = i;
        setActiveIndex(i);
        shine.setValue(0);
        Animated.timing(shine, { toValue: 1, duration: 650, useNativeDriver: true }).start();
      }
    });
    return () => scrollX.removeListener(id);
  }, [scrollX, shine]);

  // Logo flottant (comme l'animation logoFloat de l'EJS)
  const float = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: -6, duration: 2200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [float]);

  // Entrée animée (pas dans le tutoriel, qui a ses propres transitions).
  const intro = useHomeIntro(!onboarding);
  const barStyle = { flexDirection: 'row', alignItems: 'center', width: '86%', maxWidth: 440 };
  // Android : une ombre dans une vue en fondu dessine un cadre gris → posée à la fin.
  const barShadow = intro.done ? 6 : 0;

  const term = q.trim();

  async function run() {
    if (!term) return;
    setError('');
    setLoading(true);
    try {
      const d = await searchWords(term);
      let rows = d.results || [];
      if (onboarding) {
        // Curé : on ne garde que « 你好 » (nihao), carte unique toujours capturable.
        const only = rows.filter((w) => w.chinese === '你好' || isExact(w, '你好') || isExact(w, 'nihao'));
        rows = (only.length ? only : rows).slice(0, 1);
      }
      setResults(rows);
      veil.setValue(1);
      setShowResults(true);
      scrollX.setValue(0);
    } catch (e) {
      setError(e.message || 'Search error');
    } finally {
      setLoading(false);
    }
  }

  async function capture(id, meaningId) {
    const key = `${id}:${meaningId}`;
    setError('');
    setCaptured((c) => ({ ...c, [key]: 'loading' }));
    // Onboarding : pas d'animation « Captured! » interne ; on ferme la popup et on
    // délègue au parent (TutorialScreen) qui fait glisser la carte vers l'onglet
    // Collection avant de passer à l'étape suivante.
    const onboardingExit = () => {
      const w = results.find((r) => r.id === id && r.meaning_id === meaningId) || null;
      setShowResults(false);
      onCaptured?.(w);
    };
    try {
      await captureWord(id, meaningId);
      setCaptured((c) => ({ ...c, [key]: true }));
      onBalanceChanged?.(); // capturer coûte 3 coins → rafraîchir le solde du header
      if (onboarding) onboardingExit();
      else runCaptureSuccess(results.find((r) => r.id === id && r.meaning_id === meaningId), cardRefs.current[key]);
    } catch (e) {
      // En onboarding, capturer est la PORTE DE SORTIE : on avance même si le mot est
      // déjà possédé (le backend renvoie une erreur) → on simule le succès + solde.
      if (onboarding) {
        setCaptured((c) => ({ ...c, [key]: true }));
        onBalanceChanged?.();
        onboardingExit();
        return;
      }
      setCaptured((c) => ({ ...c, [key]: false }));
      // Solde insuffisant : la popup « gagner des pièces » est déjà déclenchée par
      // api.js → on ferme la popup résultats pour qu'elle s'affiche proprement
      // (un seul modal à la fois, sinon iOS n'affiche pas la 2e).
      if (e?.status === 402 || e?.data?.insufficient) { setShowResults(false); return; }
      setError(e.message || 'Could not capture this word.');
    }
  }

  // Mot capturé : la carte plonge dans l'onglet Collection pendant que le calque s'efface
  // (CaptureFly), puis on repart sur une recherche vide.
  async function runCaptureSuccess(word, card) {
    Keyboard.dismiss();
    feedbackSuccess(true);
    const { width: w, height: h } = overlaySize.current;
    const from = (await centerIn(overlayRef.current, card)) || { x: w / 2, y: h * 0.48 };
    // Onglet Collection : 2e sur 5 (cf. TabBar : marge 6, icône à ~34 px au-dessus du bas).
    const bar = w >= 992 ? 560 : w;
    const to = { x: (w - bar) / 2 + 6 + 1.5 * (bar - 12) / 5, y: h - ((insets.bottom > 0 ? insets.bottom + 6 : 12) + 34) };
    setFly({ word, from, to });
  }
  function onFlyLanded() {
    onCaptured?.(fly.word);
    setShowResults(false);
    setFly(null);
    setQ('');
    setResults([]);
    setCaptured({});
    setError('');
  }

  // ── Popup New word ─────────────────────────────────────────────────────────
  // Depuis la carte "Create" : préremplit selon que le terme est chinois ou non.
  function openCreate() {
    setEditorError('');
    pinyinTouched.current = false; // pinyin auto-généré depuis le chinois (zh)
    if (isZh) {
      // Chinois : le terme cherché peut être du hanzi (→ slot terme) ou un sens
      // anglais (→ slot traduction, l'utilisateur saisira le hanzi).
      setEditor(
        isChinese(term)
          ? { chinese: term, pinyin: '', englishList: [''], description: '' }
          : { chinese: '', pinyin: '', englishList: [term], description: '' }
      );
    } else {
      // Autre langue apprise (en/fr) : les deux champs sont latins → on ne peut
      // pas deviner si le terme cherché est le mot APPRIS ou sa TRADUCTION (on
      // cherche dans les deux langues). On laisse les champs vides et on propose
      // le terme en gélule sous CHAQUE champ (cf. WordEditor) → le user choisit.
      setEditor({ chinese: '', pinyin: '', englishList: [''], description: '', term });
    }
  }
  // Depuis une carte trouvée : "éditer avant de capturer". Le backend réutilise
  // le lexème du dico (par terme) et ENRICHIT son concept avec la glose saisie
  // (ils rejoint le concept de they), au lieu de créer une ligne orpheline.
  function openEdit(w) {
    setEditorError('');
    pinyinTouched.current = !!(w.pinyin || '').trim(); // garde le pinyin existant
    setEditor({
      personalize: true,
      chinese: w.chinese || '',
      pinyin: w.pinyin || '',
      englishList: (w.english || '').split('/').map((s) => s.trim()).filter(Boolean).length
        ? (w.english || '').split('/').map((s) => s.trim()).filter(Boolean)
        : [''],
      description: w.description || '',
    });
  }
  function setField(key, value) {
    setEditor((e) => ({ ...e, [key]: value }));
  }
  function setEnglishAt(i, value) {
    setEditor((e) => {
      const list = [...e.englishList];
      list[i] = value;
      return { ...e, englishList: list };
    });
  }
  function addEnglish() {
    setEditor((e) => ({ ...e, englishList: [...e.englishList, ''] }));
  }
  function removeEnglish(i) {
    setEditor((e) => ({ ...e, englishList: e.englishList.filter((_, idx) => idx !== i) }));
  }

  async function saveNewWord() {
    const chinese = (editor.chinese || '').trim();
    const english = editor.englishList.map((s) => s.trim()).filter(Boolean).join(' / ');
    const pinyin = (editor.pinyin || '').trim();
    const description = (editor.description || '').trim();
    if (!chinese) return setEditorError(`${learnMeta.label} word is required.`);
    if (!english) return setEditorError(`At least one ${natMeta.label} translation is required.`);

    setSaving(true);
    setEditorError('');
    try {
      const d = await createWord({ chinese, pinyin, english, description });
      if (d.word) setCaptured((c) => ({ ...c, [d.word.id]: true }));
      onBalanceChanged?.(); // création coûte 3 coins → rafraîchir le solde
      setEditor(null);
      runCaptureSuccess({ chinese, pinyin, english }); // même envol que la capture directe
    } catch (e) {
      // Solde insuffisant : popup « gagner des pièces » déjà déclenchée par api.js
      // → on ferme l'éditeur + la popup résultats (un seul modal à la fois).
      if (e?.status === 402 || e?.data?.insufficient) { setEditor(null); setShowResults(false); return; }
      setEditorError(e.message || 'Could not add the word.');
    } finally {
      setSaving(false);
    }
  }

  // Overlay plein écran → padding pour centrer la 1re / dernière carte du carrousel.
  const sidePad = Math.max(16, (screenW - CARD_W) / 2);

  // Tap hors de la barre → blur. Uniquement en natif : sur web, le navigateur
  // gère déjà le blur au clic extérieur, et un Pressable capterait le focus
  // (clic = focus puis dismiss immédiat → champ impossible à sélectionner).
  const DismissArea = Platform.OS === 'web' ? View : Pressable;
  const dismissProps = Platform.OS === 'web' ? {} : { onPress: () => Keyboard.dismiss() };

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.jiayou }}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <DismissArea {...dismissProps} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingBottom: 96 }}>
          <Animated.View style={[{ marginBottom: 28 }, softRise(intro.title)]}>
            <Animated.Text style={[titleChar, { transform: [{ translateY: float }] }]}>加油</Animated.Text>
          </Animated.View>

          <Animated.View style={[{ width: '100%' }, softRise(intro.line)]}>
          <Text
            style={onboarding ? {
              // Tutoriel : même titre gras que les autres pages, plus lisible que le manuscrit.
              color: '#fff', width: '100%', fontSize: 28, fontWeight: '900', letterSpacing: -0.5, textAlign: 'center', marginBottom: helper ? 8 : 16,
            } : {
              color: '#fff', width: '100%',
              fontFamily: fontsLoaded ? 'LaBelleAurore_400Regular' : undefined,
              fontStyle: fontsLoaded ? 'normal' : 'italic',
              fontSize: 26, lineHeight: 38, marginBottom: 16, textAlign: 'center', paddingHorizontal: 20,
            }}
          >
            {subtitle || 'Start capturing'}
          </Text>
          </Animated.View>

          {helper ? (
            <Text style={{ color: 'rgba(255,255,255,0.92)', fontSize: 16, lineHeight: 22, fontWeight: '500', textAlign: 'center', maxWidth: 320, marginBottom: 22 }}>{helper}</Text>
          ) : null}

          <Animated.View
            style={[{ width: '100%', alignItems: 'center' }, softRise(intro.bar)]}
          >
          {Platform.OS === 'web' ? (
            // Web : la barre prend toute la largeur au repos (bouton caché) ; le
            // bouton apparaît dès le focus OU dès qu'il y a du texte (le texte le
            // garde monté pour que le clic aboutisse malgré le blur du navigateur).
            <View style={barStyle}>
              <TextInput
                value={q}
                onChangeText={setQ}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                placeholder={screenW < 420 ? 'Search a word…' : (isZh ? 'Chinese, pinyin or English…' : `${learnMeta.label} or ${natMeta.label}…`)}
                placeholderTextColor="#adb5bd"
                autoCapitalize="none" autoCorrect={false} returnKeyType="search" onSubmitEditing={run}
                style={{
                  flex: 1, minWidth: 0, height: BAR_H, backgroundColor: '#fff', borderRadius: BAR_H / 2, paddingHorizontal: 24,
                  fontSize: 18, textAlign: 'center', color: COLORS.jiayou, fontWeight: '500',
                  shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.15, shadowRadius: 30, elevation: barShadow,
                }}
              />
              {searchFocused || term ? (
                <Pressable onPress={run} disabled={loading}
                  style={{ marginLeft: 10, width: BAR_H, height: BAR_H, borderRadius: BAR_H / 2, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center',
                    shadowColor: '#000', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.18, shadowRadius: 14, elevation: 6 }}>
                  {loading ? <ActivityIndicator color={COLORS.jiayou} /> : <Ionicons name="search" size={23} color={COLORS.jiayou} />}
                </Pressable>
              ) : null}
            </View>
          ) : (
            // Natif : la barre rétrécit et le bouton loupe s'y "détache" au focus.
            <View style={barStyle}>
              <AnimatedTextInput
                value={q}
                onChangeText={setQ}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                placeholder={screenW < 420 ? 'Search a word…' : (isZh ? 'Chinese, pinyin or English…' : `${learnMeta.label} or ${natMeta.label}…`)}
                placeholderTextColor="#adb5bd"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                onSubmitEditing={run}
                style={{
                  flex: 1, height: BAR_H,
                  marginRight: detach.interpolate({ inputRange: [0, 1], outputRange: [0, BAR_H + 8] }),
                  backgroundColor: '#fff', borderRadius: BAR_H / 2, paddingHorizontal: 24,
                  fontSize: 18, textAlign: 'center', color: COLORS.jiayou, fontWeight: '500',
                  shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.15, shadowRadius: 30, elevation: barShadow,
                }}
              />
              <Animated.View
                pointerEvents={detachOn ? 'auto' : 'none'}
                style={{
                  position: 'absolute', right: 0, top: 0, bottom: 0, justifyContent: 'center',
                  opacity: detach,
                  transform: [{ scale: detach.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
                }}
              >
                <Pressable
                  onPress={run}
                  disabled={loading}
                  style={{
                    width: BAR_H, height: BAR_H, borderRadius: BAR_H / 2, backgroundColor: '#fff',
                    alignItems: 'center', justifyContent: 'center',
                    shadowColor: '#000', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.18, shadowRadius: 14,
                    // Pas d'elevation : Android dessine son ombre même quand le bouton est transparent.
                  }}
                >
                  {loading ? <ActivityIndicator color={COLORS.jiayou} /> : <Ionicons name="search" size={23} color={COLORS.jiayou} />}
                </Pressable>
              </Animated.View>
            </View>
          )}
          </Animated.View>

          {error ? <Text style={{ color: '#fff', marginTop: 14, fontWeight: '600' }}>{error}</Text> : null}

          {/* Onboarding : bulle de guidance translucide (encoche intégrée pointant
              vers le bouton loupe, fond blanc transparent, texte blanc). */}
          {hint && !showResults ? (
            <View style={{ marginTop: 14, width: '86%', maxWidth: 440 }}>
              {/* Bulle OPAQUE blanche + encoche blanche (même couleur) : l'encoche
                  chevauche de 1px le haut de la bulle (blanc sur blanc) → aucune
                  ligne visible, le triangle fait corps avec la bulle. */}
              <View style={{ position: 'absolute', top: 0, right: BAR_H / 2 - 9, width: 0, height: 0, borderLeftWidth: 9, borderRightWidth: 9, borderBottomWidth: 10, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: '#fff', zIndex: 1 }} />
              <View style={{ alignSelf: 'flex-end', marginTop: 9, backgroundColor: '#fff', borderRadius: 16, paddingVertical: 10, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 7, shadowColor: '#0b1a40', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.18, shadowRadius: 10, elevation: 4 }}>
                <Ionicons name="search" size={15} color={COLORS.jiayou} />
                <Text style={{ color: COLORS.jiayou, fontWeight: '800', fontSize: 14 }}>{hint}</Text>
              </View>
            </View>
          ) : null}
        </DismissArea>
      </KeyboardAvoidingView>

      {/* ── Résultats : overlay PLEIN ÉCRAN en verre (flou) ──────────────────
          Au lieu d'une popup blanche, tout l'écran passe sous un calque flouté
          (glass) et les grandes cartes flottent dessus, scrollables (carrousel
          ancré : snap + scale/opacité). L'éditeur "New word" est rendu DANS ce
          même overlay (une seule <Modal> à la fois, sinon iOS empile deux modals
          transparents) mais sur une carte blanche pleine, pour la lisibilité du
          formulaire. Tap dehors : ferme l'éditeur → retour au carrousel ; sinon
          ferme l'overlay. */}
      <RNModal
        visible={showResults}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => { if (!fly) (editor ? setEditor(null) : setShowResults(false)); }}
      >
        <View ref={overlayRef} collapsable={false} pointerEvents={fly ? 'none' : 'auto'} onLayout={(e) => { overlaySize.current = e.nativeEvent.layout; }} style={{ flex: 1 }}>
        <Animated.View style={{ flex: 1, opacity: veil }}>
        <BlurView
          intensity={100}
          tint="dark"
          experimentalBlurMethod="dimezisBlurView"
          style={{ flex: 1 }}
        >
          {/* Overlay PLEIN ÉCRAN (dans un <Modal> : couvre aussi le header de l'app
              et la tab bar). Voile sombre assez opaque : masque tout le fond même là
              où le flou natif est limité (Android), le flou venant en plus (iOS/web). */}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(14,18,42,0.55)' }]} />
          {/* Tap dehors = fermer (derrière le contenu). */}
          <Pressable style={StyleSheet.absoluteFill} onPress={() => (editor ? setEditor(null) : setShowResults(false))} />

          {editor ? (
            <KeyboardAvoidingView
              pointerEvents="box-none"
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 }}
            >
              <View style={{
                width: '100%', maxWidth: 480, maxHeight: '88%', backgroundColor: '#fff', borderRadius: 24, overflow: 'hidden',
                shadowColor: '#000', shadowOffset: { width: 0, height: 20 }, shadowOpacity: 0.25, shadowRadius: 40, elevation: 16,
              }}>
                <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 22 }}>
                  <WordEditor
                    editor={editor}
                    saving={saving}
                    editorError={editorError}
                    isZh={isZh}
                    termLabel={learnMeta.label}
                    transLabel={natMeta.label}
                    onClose={() => setEditor(null)}
                    setField={setField}
                    setEnglishAt={setEnglishAt}
                    addEnglish={addEnglish}
                    removeEnglish={removeEnglish}
                    suggestions={availableSuggestions}
                    onAddSuggestion={addSuggestion}
                    onPinyinEdit={(v) => { pinyinTouched.current = true; setField('pinyin', v); }}
                    onSave={saveNewWord}
                  />
                </ScrollView>
              </View>
            </KeyboardAvoidingView>
          ) : (
            <View pointerEvents="box-none" style={{ flex: 1, justifyContent: 'center', paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }}>
              {/* En-tête : juste au-dessus des cartes (tout le groupe est centré). */}
              <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, marginBottom: 14 }}>
                <Text style={{ color: '#fff', fontSize: 17, fontWeight: '800', flex: 1, marginRight: 12 }}>
                  {foundLabel && results.length ? foundLabel : `${results.length} result${results.length === 1 ? '' : 's'}`}
                </Text>
                <Pressable
                  onPress={() => setShowResults(false)}
                  hitSlop={10}
                  style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}
                >
                  <Ionicons name="close" size={22} color="#fff" />
                </Pressable>
              </View>


              {/* Carrousel de grandes cartes. */}
              <Animated.ScrollView
                  ref={carouselRef}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  snapToInterval={ITEM_W}
                  snapToAlignment="center"
                  decelerationRate="normal"
                  scrollEventThrottle={16}
                  onScroll={Animated.event(
                    [{ nativeEvent: { contentOffset: { x: scrollX } } }],
                    { useNativeDriver: true }
                  )}
                  contentContainerStyle={{ paddingVertical: 12, gap: CARD_GAP, alignItems: 'center' }}
                >
                  {/* Spacer de tête : centre la 1re carte ET ferme l'overlay si on tape
                      le flou à gauche des cartes (le ScrollView capte ces taps, donc le
                      backdrop plein écran derrière ne les reçoit pas). */}
                  <Pressable
                    onPress={() => setShowResults(false)}
                    style={{ width: Math.max(0, sidePad - CARD_GAP), height: CARD_H }}
                  />

                  {results.map((w, i) => {
                    // Une carte = un SENS (w.id × w.meaning_id) → clé par sens.
                    const key = `${w.id}:${w.meaning_id}`;
                    // Onboarding : toujours capturable (on ignore w.owned) — capturer
                    // est la porte de sortie, même si le mot est déjà possédé.
                    const owned = onboarding ? captured[key] === true : (w.owned || captured[key] === true);
                    const st = captured[key];
                    // Ancrage : la carte centrée est nette et grande, les voisines rétrécies
                    const inputRange = [(i - 1) * ITEM_W, i * ITEM_W, (i + 1) * ITEM_W];
                    const scale = scrollX.interpolate({ inputRange, outputRange: [0.9, 1, 0.9], extrapolate: 'clamp' });
                    // Pas de "grisé" sur les voisines (ni sur les mots déjà possédés) :
                    // on garde un fort contraste, seule la taille distingue la carte active.
                    const opacity = scrollX.interpolate({ inputRange, outputRange: [0.9, 1, 0.9], extrapolate: 'clamp' });
                    return (
                      <Animated.View key={key} ref={(el) => { cardRefs.current[key] = el; }} collapsable={false} style={{ transform: [{ scale }], opacity: fly?.word === w ? 0 : opacity }}>
                        <BoosterCard
                          w={w}
                          exact={!onboarding && isExact(w, term)}
                          owned={owned}
                          capturing={st === 'loading'}
                          onCapture={() => capture(w.id, w.meaning_id)}
                          onEdit={() => openEdit(w)}
                          shine={i === activeIndex ? shine : null}
                          isZh={isZh}
                          hideEdit={onboarding}
                        />
                      </Animated.View>
                    );
                  })}

                  {/* Création d'un nouveau mot — masquée en onboarding (résultat curé). */}
                  {!onboarding ? (
                  <Pressable
                    onPress={openCreate}
                    style={{
                      width: CARD_W, borderRadius: 24, minHeight: CARD_H, alignItems: 'center', justifyContent: 'center',
                      borderWidth: 2, borderStyle: 'dashed', borderColor: '#c9b8ec', backgroundColor: 'rgba(250,248,255,0.85)',
                    }}
                  >
                    <Ionicons name="add-circle" size={46} color="#6f42c1" />
                    <Text style={{ color: '#6f42c1', fontWeight: '700', fontSize: 16, marginTop: 10, textAlign: 'center' }} numberOfLines={2}>
                      {results.length === 0 ? 'Add this word to the base' : 'Create a new word'}
                    </Text>
                    <Text style={{ color: '#9a7fd0', fontSize: 13, fontWeight: '600', marginTop: 6, textAlign: 'center', paddingHorizontal: 16 }}>
                      {results.length === 0 ? 'Jiayou never heard about it' : 'and share it with Jiaworld'}
                    </Text>
                  </Pressable>
                  ) : null}

                  {/* Spacer de queue : symétrique, ferme aussi l'overlay (flou à droite). */}
                  <Pressable
                    onPress={() => setShowResults(false)}
                    style={{ width: Math.max(0, sidePad - CARD_GAP), height: CARD_H }}
                  />
                </Animated.ScrollView>

              {/* Navigation : flèches cliquables (desktop) + indication swipe (mobile).
                  Masquée en onboarding (une seule carte curée). */}
              {results.length > 0 && !onboarding ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, marginTop: 14 }}>
                  <Pressable
                    onPress={() => scrollToIndex(activeIndex - 1)}
                    disabled={activeIndex <= 0}
                    hitSlop={8}
                    style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center', opacity: activeIndex <= 0 ? 0.3 : 1 }}
                  >
                    <Ionicons name="chevron-back" size={24} color="#fff" />
                  </Pressable>
                  <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 13, fontWeight: '600' }}>swipe to browse</Text>
                  <Pressable
                    onPress={() => scrollToIndex(activeIndex + 1)}
                    disabled={activeIndex >= results.length}
                    hitSlop={8}
                    style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center', opacity: activeIndex >= results.length ? 0.3 : 1 }}
                  >
                    <Ionicons name="chevron-forward" size={24} color="#fff" />
                  </Pressable>
                </View>
              ) : null}
            </View>
          )}

        </BlurView>
        </Animated.View>
        {fly ? (
          <CaptureFly
            {...fly}
            isZh={isZh}
            size={{ w: CARD_W, h: CARD_H }}
            onDive={() => Animated.timing(veil, { toValue: 0, duration: 380, useNativeDriver: true }).start()}
            onLand={onFlyLanded}
          />
        ) : null}
        </View>
      </RNModal>
    </View>
  );
}

// Éditeur "New word" — rendu DANS la popup résultats (pas un Modal séparé, pour
// éviter le crash iOS des modals empilés). Scrollable : le formulaire peut
// dépasser la hauteur d'écran avec le clavier ouvert sur iPhone.
function WordEditor({ editor, saving, editorError, isZh = true, termLabel = 'Chinese', transLabel = 'English', onClose, setField, setEnglishAt, addEnglish, removeEnglish, suggestions = [], onAddSuggestion, onPinyinEdit, onSave }) {
  // Terme cherché non trouvé (en/fr) : on ne sait pas dans quelle langue il a été
  // saisi → on le propose en gélule sous CHAQUE champ tant qu'aucun n'est rempli.
  // Cliquer une gélule place le terme dans ce champ ; les deux disparaissent alors.
  const termRaw = (editor.term || '').trim();
  const termFieldEmpty = !(editor.chinese || '').trim();
  const transEmpty = !(editor.englishList || []).some((s) => (s || '').trim());
  const showTermPills = !isZh && !!termRaw && termFieldEmpty && transEmpty;
  return (
    <ScrollView
      style={{ maxHeight: 520 }}
      contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 6 }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="add-circle" size={20} color={COLORS.jiayou} />
          <Text style={{ fontSize: 17, fontWeight: '700', color: '#1a1a2e' }}>New word</Text>
        </View>
        <Pressable onPress={onClose} hitSlop={10}>
          <Ionicons name="close" size={22} color={COLORS.muted} />
        </Pressable>
      </View>

      <FieldLabel>{isZh ? 'Chinese characters' : `${termLabel} word`}</FieldLabel>
      <ModalInput value={editor.chinese} onChangeText={(v) => setField('chinese', v)} placeholder={isZh ? '汉字…' : `${termLabel} word…`} />
      {showTermPills ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: -8, marginBottom: 16 }}>
          <AddTermPill label={termRaw} onPress={() => setField('chinese', termRaw)} />
        </View>
      ) : null}

      {isZh ? (
        <>
          <FieldLabel>Pinyin</FieldLabel>
          <ModalInput
            value={editor.pinyin}
            onChangeText={onPinyinEdit}
            placeholder="Auto-generated…"
            autoCapitalize="none"
          />
        </>
      ) : null}

      <FieldLabel>{transLabel}</FieldLabel>
      {editor.englishList.map((val, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <View style={{ flex: 1 }}>
            <ModalInput value={val} onChangeText={(v) => setEnglishAt(i, v)} placeholder={`${transLabel} translation…`} noMargin />
          </View>
          {editor.englishList.length > 1 && (
            <Pressable onPress={() => removeEnglish(i)} hitSlop={8}>
              <Ionicons name="close-circle" size={22} color={COLORS.danger} />
            </Pressable>
          )}
        </View>
      ))}
      {/* Terme cherché proposé aussi comme TRADUCTION (en/fr) : le user décide si
          « X » est le mot appris ou sa traduction. */}
      {showTermPills ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          <AddTermPill label={termRaw} onPress={() => setEnglishAt(0, termRaw)} />
        </View>
      ) : null}
      {/* Suggestions de traduction en gélules cliquables (chinois→anglais). Tant
          qu'il en reste, elles remplacent le bouton « Add another translation » ;
          une fois toutes ajoutées, le bouton réapparaît. */}
      {suggestions.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          {suggestions.map((s, i) => (
            <Pressable
              key={`${s}-${i}`}
              onPress={() => onAddSuggestion?.(s)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: COLORS.jiayou, backgroundColor: '#eef4ff', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, maxWidth: '100%' }}
            >
              <Ionicons name="add" size={13} color={COLORS.jiayou} />
              <Text style={{ color: COLORS.jiayou, fontWeight: '600', fontSize: 13 }} numberOfLines={1}>{s}</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <Pressable onPress={addEnglish} style={{ marginBottom: 16 }}>
          <Text style={{ color: COLORS.jiayou, fontWeight: '600', fontSize: 13 }}>
            <Ionicons name="add-circle-outline" size={13} color={COLORS.jiayou} />  Add another translation
          </Text>
        </Pressable>
      )}

      <FieldLabel>Description (optional)</FieldLabel>
      <ModalInput
        value={editor.description}
        onChangeText={(v) => setField('description', v)}
        placeholder="Add a short description…"
        multiline
      />

      {editorError ? (
        <Text style={{ color: COLORS.danger, fontSize: 13, marginBottom: 10, fontWeight: '600' }}>{editorError}</Text>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 12, marginTop: 4 }}>
        <Button title="Cancel" variant="secondary" onPress={onClose} style={{ flex: 1, justifyContent: 'center' }} textStyle={{ color: COLORS.muted }} />
        <Button loading={saving} onPress={onSave} style={{ flex: 1, justifyContent: 'center' }}>
          <>Capture (3 <Feet size={14} color="#fff" />)</>
        </Button>
      </View>
    </ScrollView>
  );
}

// Gélule « ＋ terme » proposée sous un champ quand le mot cherché n'est pas trouvé
// (même style que les suggestions de traduction) : le user place le terme ici.
function AddTermPill({ label, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: COLORS.jiayou, backgroundColor: '#eef4ff', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, maxWidth: '100%' }}
    >
      <Ionicons name="add" size={13} color={COLORS.jiayou} />
      <Text style={{ color: COLORS.jiayou, fontWeight: '600', fontSize: 13 }} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

function FieldLabel({ children }) {
  return (
    <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.muted, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 6 }}>
      {children}
    </Text>
  );
}

function ModalInput({ noMargin, multiline, ...props }) {
  return (
    <TextInput
      placeholderTextColor="#adb5bd"
      autoCorrect={false}
      multiline={multiline}
      style={{
        backgroundColor: '#f8f9fa', borderWidth: 1, borderColor: '#e3e8f7', borderRadius: 12,
        paddingVertical: 12, paddingHorizontal: 14, fontSize: 15, color: '#1a1a2e',
        marginBottom: noMargin ? 0 : 16, minHeight: multiline ? 72 : undefined,
        textAlignVertical: multiline ? 'top' : 'center',
      }}
      {...props}
    />
  );
}

function BoosterCard({ w, exact, owned, capturing, onCapture, onEdit, shine, isZh = true, hideEdit = false }) {
  const { t } = useT();
  // Reflet : bande de lumière diagonale qui traverse la carte quand elle se cale.
  const shineTx = shine
    ? shine.interpolate({ inputRange: [0, 1], outputRange: [-90, CARD_W + 90] })
    : null;
  const shineOpacity = shine
    ? shine.interpolate({ inputRange: [0, 0.15, 0.8, 1], outputRange: [0, 0.75, 0.75, 0] })
    : null;

  // Mot principal = langue apprise. Anglais appris → anglais en bleu ; sinon chinois.
  // Le terme APPRIS est toujours w.chinese ; w.english est sa traduction native.
  const primary = w.chinese;

  return (
    // Wrapper : porte l'ombre (pas d'overflow, sinon l'ombre iOS serait rognée).
    // Ombre marquée → les cartes "flottent" nettement sur le calque flou.
    <View style={{ borderRadius: 24, shadowColor: '#0b1a40', shadowOffset: { width: 0, height: 14 }, shadowOpacity: 0.22, shadowRadius: 26, elevation: 12 }}>
      {/* Conteneur qui CLIPPE : contient le contenu + le reflet. */}
      <View
        style={{
          width: CARD_W, minHeight: CARD_H, borderRadius: 24, padding: 22, paddingTop: 26, overflow: 'hidden', backgroundColor: '#f4f7ff',
          borderWidth: exact ? 1.5 : 1, borderColor: exact ? COLORS.jiayou : '#e3e8f7',
        }}
      >
      {exact && (
        <View style={{ position: 'absolute', top: 10, left: 12, zIndex: 2, backgroundColor: COLORS.jiayou, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
          <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700', letterSpacing: 0.5 }}>EXACT</Text>
        </View>
      )}

      {/* Infos du mot — centrées, occupent l'espace jusqu'au bouton du bas. */}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        {/* L'anglais est bien plus long que les caractères → plus petit, sur
            plusieurs lignes, et rétréci pour tenir dans la carte étroite. */}
        <Text
          numberOfLines={isZh ? 1 : 3}
          adjustsFontSizeToFit
          minimumFontScale={0.5}
          style={{ fontSize: isZh ? 52 : 30, fontWeight: '800', color: COLORS.jiayou, textAlign: 'center' }}
        >
          {primary}
        </Text>
        {isZh ? (
          <>
            <Text style={{ color: '#6c757d', fontSize: 18, marginTop: 10 }}>{w.pinyin}</Text>
            <Text style={{ color: '#1a1a2e', fontWeight: '600', fontSize: 16, marginTop: 6, textAlign: 'center' }}>{w.english}</Text>
          </>
        ) : (
          <Text style={{ color: '#1a1a2e', fontWeight: '700', fontSize: 20, marginTop: 12, textAlign: 'center' }}>{w.english}</Text>
        )}
        <Text style={{ color: '#adb5bd', fontSize: 12, marginTop: 10 }}>
          {w.dictionary ? 'Dictionary' : (w.owner_count || 0) > 0 ? `${w.owner_count} user${w.owner_count === 1 ? '' : 's'}` : ' '}
        </Text>
      </View>

      {/* Zone d'action, collée en bas : bouton principal + lien secondaire. */}
      <View style={{ width: '100%' }}>
        {owned ? (
          <View style={{ backgroundColor: '#d4edda', borderRadius: 999, paddingVertical: 10, alignItems: 'center' }}>
            <Text style={{ color: '#198754', fontWeight: '700', fontSize: 13 }}>✓ Captured</Text>
          </View>
        ) : (
          <Button onPress={onCapture} loading={capturing} size="sm" fullWidth style={{ paddingVertical: 10 }}>
            <>{t('wc_capture')} <Feet size={13} color="#fff" /></>
          </Button>
        )}
        {(!owned && !hideEdit) ? (
          <Pressable onPress={onEdit} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingTop: 12 }}>
            <Ionicons name="pencil" size={13} color={COLORS.jiayou} />
            <Text style={{ color: COLORS.jiayou, fontSize: 13, fontWeight: '700' }}>Edit before capture</Text>
          </Pressable>
        ) : null}
      </View>

      {/* Reflet de lumière (au-dessus de tout, ne capte pas les taps). */}
      {shine ? (
        <Animated.View
          pointerEvents="none"
          style={{ position: 'absolute', top: -30, bottom: -30, width: 70, opacity: shineOpacity, transform: [{ translateX: shineTx }, { rotate: '18deg' }] }}
        >
          <LinearGradient
            colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.85)', 'rgba(255,255,255,0)']}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
            style={{ flex: 1 }}
          />
        </Animated.View>
      ) : null}
      </View>
    </View>
  );
}
