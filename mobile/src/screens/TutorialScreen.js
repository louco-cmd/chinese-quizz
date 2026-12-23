import { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable, TextInput, ScrollView, ActivityIndicator, Animated } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { completeTutorial, getMe, searchWords, getMarketPacks, addStarterWords } from '../api';
import { Button } from '../ui';
import Feet from '../components/Feet';
import { Confetti } from '../components/quizJuice';
import { PackCard } from '../components/PackMarket';
import WordCapturePopup from '../components/WordCapturePopup';
import QuizPlayScreen from './QuizPlayScreen';
import { COLORS } from '../theme';
import { useT } from '../i18n';

// ════════════════════════════════════════════════════════════════════════════
//  TUTORIEL ÉLÈVE — histoire interactive (remplace l'ancien carrousel d'images).
//  5 étapes où l'utilisateur AGIT pour de vrai : il découvre son solde, capture
//  son 1er mot (你好, -3 ₵), voit des packs de la communauté, reçoit 10 mots de
//  base et joue son 1er quiz (vrai moteur), puis arrive sur l'app.
//  Copie trilingue locale (EN/FR/ZH) → pas de clés i18n à multiplier.
// ════════════════════════════════════════════════════════════════════════════

const STRINGS = {
  en: {
    s1_title: 'Hello {name} 👋',
    s1_body: 'Welcome to Jiayou! So happy to see you here. Ready to start learning Chinese? Here are some chicken feet coins to start playing.',
    s1_balance: 'your balance',
    s1_cta: 'Capture them',
    s2_title: 'Build your word collection',
    s2_body: 'Jiayou helps you build your own word database. Search a word, capture it, and start collecting.',
    s2_hint: 'Tap to search',
    s2_search: 'Search',
    s2_capture: 'Capture',
    s2_searching: 'Searching…',
    s2_none: 'Try another spelling, e.g. “nihao”.',
    s3_title: 'A collaborative platform',
    s3_body: 'You just captured your first word for 3 coins — amazing! Jiayou is collaborative: you can also spend coins to capture packs created by other learners.',
    s3_packs: 'Packs from the community',
    s3_cta: 'Got it',
    s4_title: 'Your first words are ready',
    s4_body: 'We added 10 basic words to your collection. Time to learn! Quiz yourself to memorize them and earn coins.',
    s4_cta: 'Start my first quiz',
    s4_loading: 'Preparing your words…',
    s5_title: 'You got your first pay! 🎉',
    s5_body: 'Amazing! Keep capturing words, quizzing yourself, and challenging your friends in duels to learn Chinese and earn more coins.',
    s5_cta: 'Enter Jiayou',
    words: 'words',
    friend: 'friend',
  },
  fr: {
    s1_title: 'Bonjour {name} 👋',
    s1_body: 'Bienvenue sur Jiayou ! Ravi de te voir ici. Prêt·e à apprendre le chinois ? Voici quelques pieds de poule pour commencer à jouer.',
    s1_balance: 'ton solde',
    s1_cta: 'Les récupérer',
    s2_title: 'Construis ta collection de mots',
    s2_body: 'Jiayou t’aide à bâtir ta propre base de mots. Cherche un mot, capture-le, et commence ta collection.',
    s2_hint: 'Tape pour chercher',
    s2_search: 'Chercher',
    s2_capture: 'Capturer',
    s2_searching: 'Recherche…',
    s2_none: 'Essaie une autre orthographe, ex. « nihao ».',
    s3_title: 'Une plateforme collaborative',
    s3_body: 'Tu viens de capturer ton premier mot pour 3 pièces — génial ! Jiayou est collaboratif : tu peux aussi dépenser des pièces pour capturer des packs créés par d’autres élèves.',
    s3_packs: 'Des packs de la communauté',
    s3_cta: 'Compris',
    s4_title: 'Tes premiers mots sont prêts',
    s4_body: 'On a ajouté 10 mots de base à ta collection. Place à l’apprentissage ! Fais un quiz pour les mémoriser et gagner des pièces.',
    s4_cta: 'Lancer mon premier quiz',
    s4_loading: 'Préparation de tes mots…',
    s5_title: 'Tu as reçu ta première paie ! 🎉',
    s5_body: 'Génial ! Continue de capturer des mots, de faire des quiz et de défier tes amis en duel pour apprendre le chinois et gagner plus de pièces.',
    s5_cta: 'Entrer sur Jiayou',
    words: 'mots',
    friend: 'toi',
  },
  zh: {
    s1_title: '你好 {name} 👋',
    s1_body: '欢迎来到 Jiayou！很高兴见到你。准备好开始学中文了吗？这里有一些鸡爪币，让你开始畅玩。',
    s1_balance: '你的余额',
    s1_cta: '收下它们',
    s2_title: '建立你的词库',
    s2_body: 'Jiayou 帮你建立自己的词库。搜索一个词，收集它，开始你的收藏。',
    s2_hint: '点击搜索',
    s2_search: '搜索',
    s2_capture: '收集',
    s2_searching: '搜索中…',
    s2_none: '换个拼写试试，例如 “nihao”。',
    s3_title: '一个协作平台',
    s3_body: '你刚刚花 3 枚金币收集了第一个词——太棒了！Jiayou 是协作式的：你还可以用金币收集其他学习者创建的词包。',
    s3_packs: '来自社区的词包',
    s3_cta: '明白了',
    s4_title: '你的第一批词已就绪',
    s4_body: '我们为你的词库添加了 10 个基础词。开始学习吧！做个小测验来记住它们并赚取金币。',
    s4_cta: '开始我的第一个测验',
    s4_loading: '正在准备你的词…',
    s5_title: '你拿到第一笔报酬啦！🎉',
    s5_body: '太棒了！继续收集词语、做测验、在对战中挑战好友，学中文、赚更多金币。',
    s5_cta: '进入 Jiayou',
    words: '词',
    friend: '朋友',
  },
};

const TOTAL = 5;

export default function TutorialScreen({ onDone, onClose }) {
  const { lang, t } = useT();
  const insets = useSafeAreaInsets();
  const S = STRINGS[lang] || STRINGS.en;
  const tr = (k, vars) => {
    let s = S[k] || STRINGS.en[k] || k;
    if (vars) Object.keys(vars).forEach((v) => { s = s.replace(`{${v}}`, vars[v]); });
    return s;
  };

  const [step, setStep] = useState(1);
  const [me, setMe] = useState(null);         // { name, balance, learning_lang, native_lang }
  const [balance, setBalance] = useState(null);
  const [finishing, setFinishing] = useState(false);

  // Étape 2 (capture).
  const [query, setQuery] = useState('nihao');
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState(null);  // premier résultat de recherche
  const [searched, setSearched] = useState(false);
  const [showCapture, setShowCapture] = useState(false); // popup de capture ouverte

  // Étape 3 (packs).
  const [packs, setPacks] = useState(null);

  // Étape 4 (quiz).
  const [seeding, setSeeding] = useState(false);
  const [quizCfg, setQuizCfg] = useState(null);

  // Animation d'apparition à chaque étape.
  const fade = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(14)).current;
  useEffect(() => {
    fade.setValue(0); slide.setValue(14);
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 320, useNativeDriver: true }),
      Animated.spring(slide, { toValue: 0, friction: 8, tension: 60, useNativeDriver: true }),
    ]).start();
  }, [step]);

  useEffect(() => {
    let alive = true;
    getMe().then((m) => { if (alive) { setMe(m); setBalance(m?.balance ?? null); } }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // Charge quelques packs bon marché de la communauté à l'arrivée sur l'étape 3.
  useEffect(() => {
    if (step !== 3 || packs !== null) return;
    getMarketPacks({ sort: 'price_asc', learning: me?.learning_lang || '', native: me?.native_lang || '' })
      .then((d) => setPacks((d.packs || []).filter((p) => !p.owned && !p.is_mine).slice(0, 3)))
      .catch(() => setPacks([]));
  }, [step, packs, me]);

  const name = (me?.name || '').trim() || tr('friend');
  const learningZh = (me?.learning_lang || 'zh') === 'zh';

  async function finish() {
    setFinishing(true);
    try { await completeTutorial(); } catch { /* non bloquant */ }
    onDone?.();
  }

  async function doSearch() {
    const q = query.trim();
    if (!q || searching) return;
    setSearching(true); setSearched(true); setResult(null);
    try {
      const d = await searchWords(q);
      setResult((d.results || [])[0] || null);
    } catch { setResult(null); } finally { setSearching(false); }
  }

  // La capture réelle est faite par WordCapturePopup (comme ailleurs dans l'app).
  // Ici on ne fait que rafraîchir le solde et avancer à l'étape 3.
  function onWordCaptured() {
    getMe().then((m) => setBalance(m?.balance ?? null)).catch(() => {});
    setShowCapture(false);
    setStep(3);
  }

  async function startFirstQuiz() {
    if (seeding) return;
    setSeeding(true);
    try {
      const d = await addStarterWords();
      const ids = d?.ids || [];
      if (ids.length) {
        setQuizCfg({ type: learningZh ? 'pinyin' : 'word', count: ids.length, ids, title: 'Jiayou' });
      } else {
        setStep(5); // rien à seed (cas limite) → on passe à la fin
      }
    } catch {
      setStep(5);
    } finally { setSeeding(false); }
  }

  // ── Quiz plein écran : vrai moteur, retour → étape finale ──
  // QuizPlayScreen n'a pas de SafeAreaView (normalement rendu sous le Header de
  // l'app) → ici on l'enveloppe pour que sa TopBar ne passe pas sous l'encoche.
  if (quizCfg) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#f8f9fa' }} edges={['top']}>
        <QuizPlayScreen
          config={quizCfg}
          onExit={() => { setQuizCfg(null); setStep(5); }}
        />
      </SafeAreaView>
    );
  }

  const anim = { opacity: fade, transform: [{ translateY: slide }] };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
      {/* En-tête : logo + fermer éventuel + progression */}
      <View style={{ height: 56, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 28, fontWeight: '700', color: COLORS.jiayou, letterSpacing: 2 }}>加油</Text>
        {onClose ? (
          <Pressable onPress={onClose} hitSlop={10} style={{ position: 'absolute', right: 18, top: 16 }}>
            <Ionicons name="close" size={24} color={COLORS.muted} />
          </Pressable>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', paddingBottom: 8 }}>
        {Array.from({ length: TOTAL }).map((_, i) => (
          <View key={i} style={{ height: 6, borderRadius: 20, width: i + 1 === step ? 22 : 6, backgroundColor: i + 1 <= step ? COLORS.jiayou : '#dbe2f0' }} />
        ))}
      </View>

      <Animated.View style={[{ flex: 1 }, anim]}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 26, paddingBottom: step >= 2 ? 110 : 28, justifyContent: 'center' }}>
          {step === 1 && (
            <View style={{ alignItems: 'center' }}>
              <Text style={titleStyle}>{tr('s1_title', { name })}</Text>
              <Text style={bodyStyle}>{tr('s1_body')}</Text>
              <View style={{ marginTop: 26, alignItems: 'center', backgroundColor: '#fff8e8', borderRadius: 24, paddingVertical: 22, paddingHorizontal: 40, borderWidth: 1, borderColor: '#f3e2b8' }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#b8860b', textTransform: 'uppercase', letterSpacing: 1 }}>{tr('s1_balance')}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
                  <Text style={{ fontSize: 52, fontWeight: '900', color: '#1a1a2e' }}>{balance ?? '…'}</Text>
                  <Feet size={40} />
                </View>
              </View>
              <Button title={tr('s1_cta')} icon="sparkles" size="lg" onPress={() => setStep(2)} style={{ marginTop: 30, alignSelf: 'center' }} />
            </View>
          )}

          {step === 2 && (
            <View>
              <Text style={titleStyle}>{tr('s2_title')}</Text>
              <Text style={bodyStyle}>{tr('s2_body')}</Text>

              <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.muted, marginTop: 24, marginBottom: 10, textAlign: 'center' }}>{tr('s2_hint')}</Text>
              {/* Barre de recherche : pill blanc centré + bouton Search en Primary. */}
              <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'center', width: '100%', maxWidth: 440 }}>
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  onSubmitEditing={doSearch}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="search"
                  placeholder="nihao"
                  placeholderTextColor="#adb5bd"
                  style={{
                    flex: 1, minWidth: 0, height: 54, backgroundColor: '#fff', borderRadius: 27, paddingHorizontal: 24,
                    fontSize: 18, textAlign: 'center', color: COLORS.jiayou, fontWeight: '500',
                    shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.12, shadowRadius: 24, elevation: 5,
                  }}
                />
                <Button icon="search" title={tr('s2_search')} onPress={doSearch} loading={searching} size="lg" style={{ marginLeft: 10 }} />
              </View>

              {/* Résultat de recherche → la capture se fait dans la popup (comme l'app). */}
              <View style={{ marginTop: 20, minHeight: 150 }}>
                {searching ? (
                  <View style={{ alignItems: 'center', paddingVertical: 24 }}>
                    <ActivityIndicator color={COLORS.jiayou} />
                    <Text style={{ color: COLORS.muted, marginTop: 10 }}>{tr('s2_searching')}</Text>
                  </View>
                ) : result ? (
                  <Pressable
                    onPress={() => setShowCapture(true)}
                    style={{ backgroundColor: '#f4f7ff', borderRadius: 20, padding: 22, alignItems: 'center', borderWidth: 1, borderColor: '#e3e8f7' }}
                  >
                    <Text style={{ fontSize: 44, fontWeight: '800', color: COLORS.jiayou }}>{result.chinese}</Text>
                    {result.pinyin ? <Text style={{ color: '#6c757d', fontSize: 16, marginTop: 6 }}>{result.pinyin}</Text> : null}
                    {result.english ? <Text style={{ color: '#1a1a2e', fontWeight: '700', fontSize: 16, marginTop: 6, textAlign: 'center' }}>{result.english}</Text> : null}
                    <Button
                      onPress={() => setShowCapture(true)}
                      icon="add-circle"
                      size="lg"
                      style={{ marginTop: 18, alignSelf: 'center' }}
                    >
                      <>{tr('s2_capture')} (3 <Feet size={14} color="#fff" />)</>
                    </Button>
                  </Pressable>
                ) : searched ? (
                  <Text style={{ color: COLORS.muted, textAlign: 'center', paddingVertical: 24 }}>{tr('s2_none')}</Text>
                ) : null}
              </View>

              {/* Popup de capture réelle (-3 ₵), identique au reste de l'app. */}
              <WordCapturePopup
                word={showCapture && result ? { ...result, owned: false } : null}
                isZh={learningZh}
                onClose={() => setShowCapture(false)}
                onCaptured={onWordCaptured}
              />
            </View>
          )}

          {step === 3 && (
            <View>
              <Text style={titleStyle}>{tr('s3_title')}</Text>
              <Text style={bodyStyle}>{tr('s3_body')}</Text>

              <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 24, marginBottom: 10 }}>{tr('s3_packs')}</Text>
              {packs === null ? (
                <ActivityIndicator color={COLORS.jiayou} style={{ marginVertical: 20 }} />
              ) : packs.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                  {packs.map((p) => (
                    <View key={p.id} style={{ width: '48%' }}>
                      <PackCard pack={p} onPress={() => {}} />
                    </View>
                  ))}
                </View>
              ) : null}

              <Button title={tr('s3_cta')} icon="arrow-forward" size="lg" onPress={() => setStep(4)} style={{ marginTop: 20, alignSelf: 'center' }} />
            </View>
          )}

          {step === 4 && (
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: 92, height: 92, borderRadius: 46, backgroundColor: COLORS.jiayouContainer, alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
                <Ionicons name="school" size={46} color={COLORS.jiayou} />
              </View>
              <Text style={titleStyle}>{tr('s4_title')}</Text>
              <Text style={bodyStyle}>{tr('s4_body')}</Text>
              <Button
                title={seeding ? tr('s4_loading') : tr('s4_cta')}
                icon="play-circle"
                size="lg"
                loading={seeding}
                onPress={startFirstQuiz}
                style={{ marginTop: 30, alignSelf: 'center' }}
              />
            </View>
          )}

          {step === 5 && (
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: '#fff3cd', alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
                <Ionicons name="trophy" size={48} color="#f5b301" />
              </View>
              <Text style={titleStyle}>{tr('s5_title')}</Text>
              <Text style={bodyStyle}>{tr('s5_body')}</Text>
              <Button title={tr('s5_cta')} icon="rocket" size="lg" loading={finishing} onPress={finish} style={{ marginTop: 30, alignSelf: 'center' }} />
            </View>
          )}
        </ScrollView>
      </Animated.View>

      {/* Barre d'onglets qui se dévoile étape par étape (aperçu de l'app). */}
      {step >= 2 ? <PreviewTabBar step={step} insets={insets} t={t} /> : null}

      {/* Confettis de célébration sur la dernière étape (au-dessus du contenu). */}
      {step === 5 ? <Confetti /> : null}
    </SafeAreaView>
  );
}

// ── Aperçu de la barre d'onglets, révélée progressivement ────────────────────
// Miroir de src/components/TabBar.js (ordre + icônes). Chaque onglet apparaît à
// son étape (revealAt) ; l'onglet introduit à l'étape courante est mis en avant.
const PREVIEW_TABS = [
  { key: 'store', tkey: 'nav_store', lib: Ionicons, icon: 'storefront', revealAt: 3 },
  { key: 'collection', tkey: 'nav_collection', lib: MaterialCommunityIcons, icon: 'notebook', revealAt: 5 },
  { key: 'add', char: '加', label: 'Jiayou', revealAt: 2 },
  { key: 'quiz', tkey: 'nav_quiz', lib: MaterialCommunityIcons, icon: 'pencil-box', revealAt: 4 },
  { key: 'duels', tkey: 'nav_duels', lib: Ionicons, icon: 'game-controller', revealAt: 5 },
];
const ACTIVE_BY_STEP = { 2: 'add', 3: 'store', 4: 'quiz', 5: 'duels' };

function RevealTab({ revealed, children }) {
  const v = useRef(new Animated.Value(revealed ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: revealed ? 1 : 0, friction: 7, tension: 80, useNativeDriver: true }).start();
  }, [revealed]);
  return (
    <Animated.View style={{ flex: 1, height: 52, alignItems: 'center', justifyContent: 'center', gap: 3, opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}>
      {children}
    </Animated.View>
  );
}

function PreviewTabBar({ step, insets, t }) {
  const activeKey = ACTIVE_BY_STEP[step] || null;
  const bottomPad = insets.bottom > 0 ? insets.bottom + 6 : 12;
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#ececf0', paddingTop: 8, paddingBottom: bottomPad }}>
      <View style={{ flexDirection: 'row', alignSelf: 'center', width: '100%', maxWidth: 560, paddingHorizontal: 6 }}>
        {PREVIEW_TABS.map((tab) => {
          const revealed = step >= tab.revealAt;
          const active = activeKey === tab.key;
          const color = active ? COLORS.jiayou : COLORS.muted;
          const Icon = tab.lib;
          return (
            <RevealTab key={tab.key} revealed={revealed}>
              {tab.char
                ? <Text style={{ fontSize: 23, fontWeight: '800', lineHeight: 25, color }}>{tab.char}</Text>
                : <Icon name={tab.icon} size={22} color={color} />}
              <Text style={{ fontSize: 10.5, fontWeight: active ? '700' : '500', color }}>{tab.label || t(tab.tkey)}</Text>
            </RevealTab>
          );
        })}
      </View>
    </View>
  );
}

const titleStyle = { fontSize: 26, fontWeight: '800', color: '#1a1a2e', textAlign: 'center', marginBottom: 12 };
const bodyStyle = { fontSize: 16, color: '#4b5565', lineHeight: 24, textAlign: 'center' };
