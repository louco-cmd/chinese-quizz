import { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable, TextInput, ScrollView, ActivityIndicator, Animated, Modal, FlatList, Image } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { COUNTRIES } from '../data/countries';
import { flagEmoji } from '../components/account/EditProfilePopup';
import { completeTutorial, completeOnboarding, getMe, searchWords, getMarketPacks, addStarterWords } from '../api';
import { Button } from '../ui';
import Feet from '../components/Feet';
import { Confetti, CountUp, EntranceView } from '../components/quizJuice';
import { fxTap, fxImpact, fxSuccess } from '../onboardingFx';
import { PackCard } from '../components/PackMarket';
import WordCapturePopup from '../components/WordCapturePopup';
import Header from '../components/Header';
import QuizPlayScreen from './QuizPlayScreen';
import { COLORS, SHADOW_CARD } from '../theme';
import { useT } from '../i18n';

// Illustrations d'onboarding (jusqu'ici inutilisées) → héros de chaque étape.
const ART = {
  capture: require('../../assets/tutorial/01-capture.png'),
  challenge: require('../../assets/tutorial/02-challenge.png'),
  community: require('../../assets/tutorial/03-community.png'),
  learn: require('../../assets/tutorial/04-learn.png'),
  coins: require('../../assets/tutorial/coins.png'),
};

// ════════════════════════════════════════════════════════════════════════════
//  ONBOARDING + TUTORIEL ÉLÈVE FUSIONNÉS — une seule histoire interactive.
//  Étapes (clé) : profile (nom, optionnelle) → welcome (solde) → search (capture
//  你好, -3 ₵) → packs (communauté) → quiz (vrai moteur sur 10 mots) → celebrate.
//  Quand `collectProfile`, l'étape 1 saisit le nom et appelle completeOnboarding.
//  Copie trilingue locale (EN/FR/ZH).
// ════════════════════════════════════════════════════════════════════════════

const STRINGS = {
  en: {
    profile_title: 'Welcome to Jiayou! 👋',
    profile_body: 'Let’s get you set up. What should we call you?',
    profile_name_label: 'Your name',
    profile_name_ph: 'Your name…',
    profile_cta: 'Let’s start',
    profile_name_required: 'Please enter your name.',
    s1_title: 'Hello {name} 👋',
    s1_body: 'So happy to see you here. Ready to start learning Chinese? Here are some chicken feet coins to start playing.',
    s1_balance: 'your balance',
    s1_cta: 'Capture them',
    s2_title: 'Build your word collection',
    s2_body: 'Jiayou helps you build your own word database. Search a word, capture it, and start collecting.',
    s2_hint: 'Tap to search',
    s2_search: 'Search',
    s2_capture: 'Capture',
    s2_searching: 'Searching…',
    s2_none: 'Try another spelling, e.g. “nihao”.',
    s2_example: 'Try “nihao” — it becomes 你好 ✨',
    s2_reopen: 'Review {word}',
    s3_title: 'A collaborative platform',
    s3_body: 'You just captured your first word for 3 coins — amazing! Jiayou is collaborative: you can also spend coins to capture packs created by other learners.',
    s3_packs: 'Most popular packs',
    s3_cta: 'Got it',
    s3_starter_title: 'Your starter pack',
    s3_starter_sub: '10 essential words to begin',
    s3_starter_cta: 'Capture it',
    s3_starter_free: 'Free',
    s4_title: 'Your first words are ready',
    s4_body: 'We added 10 basic words to your collection. Time to learn! Quiz yourself to memorize them and earn coins.',
    s4_cta: 'Start my first quiz',
    s4_loading: 'Preparing your words…',
    s5_title: 'You\u2019re all set! 🎉',
    s5_body: 'You captured your first words, passed your first quiz and earned your first coins. Jiayou is ready — keep learning and watch your coins grow.',
    s5_cta: 'Enter Jiayou',
    s5_score_label: 'correct answers',
    s5_earned: 'earned',
    words: 'words',
    friend: 'friend',
  },
  fr: {
    profile_title: 'Bienvenue sur Jiayou ! 👋',
    profile_body: 'Faisons connaissance. Comment doit-on t’appeler ?',
    profile_name_label: 'Ton nom',
    profile_name_ph: 'Ton nom…',
    profile_cta: 'C’est parti',
    profile_name_required: 'Entre ton nom.',
    s1_title: 'Bonjour {name} 👋',
    s1_body: 'Ravi de te voir ici. Prêt·e à apprendre le chinois ? Voici quelques pieds de poule pour commencer à jouer.',
    s1_balance: 'ton solde',
    s1_cta: 'Les récupérer',
    s2_title: 'Construis ta collection de mots',
    s2_body: 'Jiayou t’aide à bâtir ta propre base de mots. Cherche un mot, capture-le, et commence ta collection.',
    s2_hint: 'Tape pour chercher',
    s2_search: 'Chercher',
    s2_capture: 'Capturer',
    s2_searching: 'Recherche…',
    s2_none: 'Essaie une autre orthographe, ex. « nihao ».',
    s2_example: 'Essaie « nihao » — ça devient 你好 ✨',
    s2_reopen: 'Revoir {word}',
    s3_title: 'Une plateforme collaborative',
    s3_body: 'Tu viens de capturer ton premier mot pour 3 pièces — génial ! Jiayou est collaboratif : tu peux aussi dépenser des pièces pour capturer des packs créés par d’autres élèves.',
    s3_packs: 'Les packs les plus populaires',
    s3_cta: 'Compris',
    s3_starter_title: 'Ton pack de démarrage',
    s3_starter_sub: '10 mots essentiels pour commencer',
    s3_starter_cta: 'Capturer',
    s3_starter_free: 'Offert',
    s4_title: 'Tes premiers mots sont prêts',
    s4_body: 'On a ajouté 10 mots de base à ta collection. Place à l’apprentissage ! Fais un quiz pour les mémoriser et gagner des pièces.',
    s4_cta: 'Lancer mon premier quiz',
    s4_loading: 'Préparation de tes mots…',
    s5_title: 'Tu es prêt ! 🎉',
    s5_body: 'Tu as capturé tes premiers mots, réussi ton premier quiz et gagné tes premières pièces. Jiayou est prêt — continue d\u2019apprendre et regarde tes pièces grimper.',
    s5_cta: 'Entrer sur Jiayou',
    s5_score_label: 'bonnes réponses',
    s5_earned: 'gagnés',
    words: 'mots',
    friend: 'toi',
  },
  zh: {
    profile_title: '欢迎来到 Jiayou！👋',
    profile_body: '先来认识一下。我们该怎么称呼你？',
    profile_name_label: '你的名字',
    profile_name_ph: '你的名字…',
    profile_cta: '开始吧',
    profile_name_required: '请输入你的名字。',
    s1_title: '你好 {name} 👋',
    s1_body: '很高兴见到你。准备好开始学中文了吗？这里有一些鸡爪币，让你开始畅玩。',
    s1_balance: '你的余额',
    s1_cta: '收下它们',
    s2_title: '建立你的词库',
    s2_body: 'Jiayou 帮你建立自己的词库。搜索一个词，收集它，开始你的收藏。',
    s2_hint: '点击搜索',
    s2_search: '搜索',
    s2_capture: '收集',
    s2_searching: '搜索中…',
    s2_none: '换个拼写试试，例如 “nihao”。',
    s2_example: '试试 “nihao” — 会变成 你好 ✨',
    s2_reopen: '查看 {word}',
    s3_title: '一个协作平台',
    s3_body: '你刚刚花 3 枚金币收集了第一个词——太棒了！Jiayou 是协作式的：你还可以用金币收集其他学习者创建的词包。',
    s3_packs: '最受欢迎的词包',
    s3_cta: '明白了',
    s3_starter_title: '你的入门词包',
    s3_starter_sub: '10 个入门必备词',
    s3_starter_cta: '收集',
    s3_starter_free: '免费',
    s4_title: '你的第一批词已就绪',
    s4_body: '我们为你的词库添加了 10 个基础词。开始学习吧！做个小测验来记住它们并赚取金币。',
    s4_cta: '开始我的第一个测验',
    s4_loading: '正在准备你的词…',
    s5_title: '一切就绪！🎉',
    s5_body: '你收集了第一批词、通过了第一个测验、赚到了第一笔金币。Jiayou 已准备好——继续学习，看着金币越攒越多。',
    s5_cta: '进入 Jiayou',
    s5_score_label: '答对',
    s5_earned: '已赚取',
    words: '词',
    friend: '朋友',
  },
};

// Ordre canonique (pour la révélation de la barre, indépendant de collectProfile).
const FLOW_ORDER = ['profile', 'welcome', 'search', 'packs', 'quiz', 'celebrate'];
const orank = (k) => FLOW_ORDER.indexOf(k);

// L'onboarding est vu par tous → on écarte les packs non « grand public »
// (titres/descriptions explicites) même s'ils sont populaires.
const PACK_BLOCKLIST = /(\bsex\b|nsfw|porn|xxx|\bdrugs?\b|🌶)/i;
function isOnboardingPack(p) {
  // On montre la vitrine (packs populaires) le plus large possible. On exclut
  // seulement ses PROPRES packs et le contenu non grand-public. On NE filtre PAS
  // les packs possédés : un nouvel élève n'en possède aucun, et sur un compte de
  // test les filtrer vidait la liste (il ne restait qu'un pack).
  if (p.is_mine) return false;
  return !PACK_BLOCKLIST.test(`${p.title || ''} ${p.description || ''}`);
}

export default function TutorialScreen({ onDone, onClose, collectProfile = false, refCode = null, initialName = '', onOnboarded }) {
  const { lang, t } = useT();
  const insets = useSafeAreaInsets();
  const S = STRINGS[lang] || STRINGS.en;
  const tr = (k, vars) => {
    let s = S[k] || STRINGS.en[k] || k;
    if (vars) Object.keys(vars).forEach((v) => { s = s.replace(`{${v}}`, vars[v]); });
    return s;
  };

  // collectProfile figé au montage (évite tout changement d'étapes en cours de route).
  const [withProfile] = useState(collectProfile);
  const STEP_KEYS = withProfile
    ? ['profile', 'welcome', 'search', 'packs', 'quiz', 'celebrate']
    : ['welcome', 'search', 'packs', 'quiz', 'celebrate'];

  const [stepIdx, setStepIdx] = useState(0);
  const cur = STEP_KEYS[stepIdx];
  const goNext = () => { fxTap(); setStepIdx((i) => Math.min(STEP_KEYS.length - 1, i + 1)); };

  const [me, setMe] = useState(null);
  const [balance, setBalance] = useState(null);
  const [finishing, setFinishing] = useState(false);

  // Étape profile (nom + pays + accroche, comme l'ancien onboarding).
  const [name, setName] = useState(initialName || '');
  const [country, setCountry] = useState(null);
  const [tagline, setTagline] = useState('');
  const [picking, setPicking] = useState(false);
  const [countryQuery, setCountryQuery] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileErr, setProfileErr] = useState('');

  // Étape search (capture).
  const [query, setQuery] = useState('nihao');
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState(null);
  const [searched, setSearched] = useState(false);
  const [showCapture, setShowCapture] = useState(false);

  // Étape packs.
  const [packs, setPacks] = useState(null);
  const [capturingStarter, setCapturingStarter] = useState(false);
  const [starterIds, setStarterIds] = useState(null); // 10 mots du pack de démarrage

  // Étape quiz.
  const [seeding, setSeeding] = useState(false);
  const [quizCfg, setQuizCfg] = useState(null);
  const [quizResult, setQuizResult] = useState(null); // { coins, correct, total }

  // Animation d'apparition à chaque étape.
  const fade = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(14)).current;
  useEffect(() => {
    fade.setValue(0); slide.setValue(14);
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 320, useNativeDriver: true }),
      Animated.spring(slide, { toValue: 0, friction: 8, tension: 60, useNativeDriver: true }),
    ]).start();
  }, [stepIdx]);

  useEffect(() => {
    let alive = true;
    getMe().then((m) => {
      if (!alive) return;
      setMe(m); setBalance(m?.balance ?? null);
      setName((n) => n || (m?.name || ''));
      setCountry((c) => c || m?.country || null);
      setTagline((tg) => tg || m?.tagline || '');
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // Charge quelques packs bon marché de la communauté à l'arrivée sur l'étape packs.
  useEffect(() => {
    if (cur !== 'packs' || packs !== null) return;
    getMarketPacks({ sort: 'popular', learning: me?.learning_lang || '', native: me?.native_lang || '' })
      .then((d) => setPacks((d.packs || []).filter(isOnboardingPack).slice(0, 8)))
      .catch(() => setPacks([]));
  }, [cur, packs, me]);

  const displayName = (name || me?.name || '').trim() || tr('friend');
  const learningZh = (me?.learning_lang || 'zh') === 'zh';

  // Données de la grille packs : pack de démarrage en tête, puis la vitrine. On
  // complète à un nombre pair (spacer) pour que la dernière rangée reste alignée.
  const gridData = [{ id: 'starter', __starter: true }, ...(packs || [])];
  if (gridData.length % 2 === 1) gridData.push({ id: '__spacer', __spacer: true });

  async function submitProfile() {
    const n = name.trim();
    if (!n) { setProfileErr(tr('profile_name_required')); return; }
    setSavingProfile(true); setProfileErr('');
    try {
      await completeOnboarding({
        role: 'student',
        name: n,
        tagline: tagline.trim(),
        country: country || null,
        learning_lang: me?.learning_lang || 'zh',
        native_lang: me?.native_lang || 'en',
        interface_lang: lang,
        ref: refCode || undefined,
      });
      onOnboarded?.();
      goNext();
    } catch (e) {
      setProfileErr(e?.message || 'Error');
    } finally { setSavingProfile(false); }
  }

  async function finish() {
    setFinishing(true);
    fxSuccess();
    try { await completeTutorial(); } catch { /* non bloquant */ }
    onDone?.();
  }

  async function doSearch() {
    const q = query.trim();
    if (!q || searching) return;
    setSearching(true); setSearched(true); setResult(null);
    try {
      const d = await searchWords(q);
      const first = (d.results || [])[0] || null;
      setResult(first);
      if (first) setShowCapture(true); // ouvre directement la popup de capture
    } catch { setResult(null); } finally { setSearching(false); }
  }

  // Capture réelle faite par WordCapturePopup → on rafraîchit le solde et on avance.
  function onWordCaptured() {
    fxSuccess();
    getMe().then((m) => setBalance(m?.balance ?? null)).catch(() => {});
    setShowCapture(false);
    goNext();
  }

  // Étape packs : capturer le pack de démarrage (= seed des 10 mots) pour continuer.
  async function captureStarterPack() {
    if (capturingStarter) return;
    setCapturingStarter(true);
    try {
      const d = await addStarterWords();
      setStarterIds(d?.ids || []);
      fxSuccess();
      getMe().then((m) => setBalance(m?.balance ?? null)).catch(() => {});
      goNext();
    } catch { goNext(); } finally { setCapturingStarter(false); }
  }

  async function startFirstQuiz() {
    if (seeding) return;
    setSeeding(true);
    try {
      let ids = starterIds;
      if (!ids || !ids.length) { const d = await addStarterWords(); ids = d?.ids || []; }
      if (ids.length) setQuizCfg({ type: learningZh ? 'pinyin' : 'word', count: ids.length, ids, title: 'Jiayou' });
      else goNext();
    } catch { goNext(); } finally { setSeeding(false); }
  }

  const anim = { opacity: fade, transform: [{ translateY: slide }] };
  const barVisible = orank(cur) >= orank('search');
  const tabBarH = 60 + (insets.bottom > 0 ? insets.bottom + 6 : 12);

  // Progressive disclosure : l'utilisateur « récupère » ses pièces via le CTA de
  // l'étape welcome (« Capture them ») → le chip solde apparaît dès l'étape search.
  const coinsRevealed = orank(cur) >= orank('search');

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      {/* Header de l'app : le chip de plan est remplacé par le stepper ; les pièces
          ne se révèlent qu'après la 1re capture ; cloche masquée (onboarding). */}
      <Header
        profile={{ ...(me || {}), balance }}
        hideLogo={false}
        hideBell
        hideBalance={!coinsRevealed}
        balanceAnimIn
        badge={<HeaderStepper stepIdx={stepIdx} total={STEP_KEYS.length} />}
        accountIcon={onClose ? 'close' : 'person-circle'}
        onAccount={onClose}
      />

      <Animated.View style={[{ flex: 1 }, anim]}>
        {quizCfg ? (
          // Quiz embarqué sous le Header, pleine hauteur (sinon le clavier pousse
          // le mot à traduire hors écran). La tab bar est masquée pendant le quiz.
          <View style={{ flex: 1, backgroundColor: '#f8f9fa' }}>
            <QuizPlayScreen
              config={quizCfg}
              hideTopBar
              onComplete={(r) => { setQuizResult(r || null); setQuizCfg(null); fxSuccess(); getMe().then((m) => setBalance(m?.balance ?? null)).catch(() => {}); goNext(); }}
              onExit={() => setQuizCfg(null)}
            />
          </View>
        ) : cur === 'packs' ? (
          // Grille 2 colonnes (comme avant) avec fondu au blanc, sans scroll.
          // Seul le pack de démarrage a un bouton « capture to continue ».
          <View style={{ flex: 1, paddingTop: 16, paddingHorizontal: 22, paddingBottom: tabBarH + 8 }}>
            <View style={{ alignItems: 'center' }}>
              <Image source={ART.community} style={{ width: 80, height: 76, resizeMode: 'contain', marginBottom: 4 }} />
              <Text style={[titleStyle, { fontSize: 22, marginBottom: 6 }]}>{tr('s3_title')}</Text>
              <Text style={[bodyStyle, { fontSize: 14, lineHeight: 20 }]}>{tr('s3_body')}</Text>
            </View>

            <View style={{ flex: 1, marginTop: 14, overflow: 'hidden' }}>
              {/* Grille 2 colonnes via FlatList (même pattern que le Store) : les
                  PackCard ont flex:1 → DIRECTS enfants d'une rangée, flex:1 = largeur
                  (pas hauteur). Enveloppés dans une colonne width:48%, flex:1 devenait
                  la hauteur et la carte s'effondrait à 0. Scroll désactivé + fondu. */}
              <FlatList
                data={gridData}
                keyExtractor={(it) => String(it.id)}
                numColumns={2}
                scrollEnabled={false}
                showsVerticalScrollIndicator={false}
                initialNumToRender={12}
                removeClippedSubviews={false}
                columnWrapperStyle={{ gap: 14 }}
                renderItem={({ item }) => {
                  if (item.__spacer) return <View style={{ flex: 1 }} />;
                  if (item.__starter) {
                    return (
                      <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 16, overflow: 'hidden', marginBottom: 18, ...SHADOW_CARD }}>
                        <View style={{ height: 72, backgroundColor: COLORS.jiayouContainer, alignItems: 'flex-start', justifyContent: 'center', paddingLeft: 14 }}>
                          <Text style={{ fontSize: 32, fontWeight: '700', color: COLORS.jiayou }}>汉</Text>
                          <View style={{ position: 'absolute', top: 8, right: 8, backgroundColor: '#ff6b35', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
                            <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>{t('st_new')}</Text>
                          </View>
                        </View>
                        <View style={{ padding: 11 }}>
                          <Text numberOfLines={1} style={{ fontSize: 14.5, fontWeight: '800', color: '#1a1a2e' }}>{tr('s3_starter_title')}</Text>
                          <Text numberOfLines={1} style={{ fontSize: 11.5, color: COLORS.mutedLight, marginTop: 2 }}>10 {t('st_words')} · {tr('s3_starter_free')}</Text>
                          <Text numberOfLines={2} style={{ fontSize: 12, color: COLORS.muted, lineHeight: 16, marginTop: 7, minHeight: 32 }}>{tr('s3_starter_sub')}</Text>
                          <Button title={tr('s3_starter_cta')} icon="add-circle" size="sm" fullWidth loading={capturingStarter} onPress={captureStarterPack} style={{ marginTop: 10 }} />
                        </View>
                      </View>
                    );
                  }
                  return <PackCard pack={item} onPress={() => {}} />;
                }}
              />
              {/* Fondu au blanc : la liste continue mais la page ne scrolle pas. */}
              <LinearGradient
                pointerEvents="none"
                colors={['rgba(255,255,255,0)', '#fff']}
                style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 96 }}
              />
            </View>
          </View>
        ) : (
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: 24, paddingHorizontal: 26, paddingBottom: barVisible ? 110 : 28 + insets.bottom, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
          {cur === 'profile' && (
            <View style={{ alignItems: 'center' }}>
              <Text style={titleStyle}>{tr('profile_title')}</Text>
              <Text style={bodyStyle}>{tr('profile_body')}</Text>
              <View style={{ width: '100%', maxWidth: 420, marginTop: 28 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.muted, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.4 }}>{tr('profile_name_label')}</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  onSubmitEditing={submitProfile}
                  maxLength={50}
                  placeholder={tr('profile_name_ph')}
                  placeholderTextColor={COLORS.mutedLight}
                  returnKeyType="done"
                  style={{ borderWidth: 1.5, borderColor: COLORS.line, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, fontSize: 17, color: '#1a1a2e' }}
                />
                {profileErr ? <Text style={{ color: COLORS.danger, fontSize: 13, fontWeight: '600', marginTop: 8 }}>{profileErr}</Text> : null}

                {/* Pays (optionnel) → ouvre le sélecteur. */}
                <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.muted, marginTop: 20, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.4 }}>{t('ob_your_country')}</Text>
                <Pressable
                  onPress={() => setPicking(true)}
                  style={{ borderWidth: 1.5, borderColor: COLORS.line, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Text style={{ fontSize: 20 }}>{flagEmoji(country)}</Text>
                    <Text style={{ fontSize: 16, color: country ? '#1a1a2e' : COLORS.mutedLight }}>
                      {country ? (COUNTRIES.find((c) => c.code === country)?.name || country) : t('ob_select_country')}
                    </Text>
                  </View>
                  <Ionicons name="chevron-down" size={18} color={COLORS.muted} />
                </Pressable>

                {/* Accroche (optionnelle). */}
                <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.muted, marginTop: 20, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.4 }}>
                  {t('ob_tagline')} · {t('ob_optional')}
                </Text>
                <TextInput
                  value={tagline}
                  onChangeText={setTagline}
                  maxLength={100}
                  placeholder={t('ob_tagline_ph')}
                  placeholderTextColor={COLORS.mutedLight}
                  style={{ borderWidth: 1.5, borderColor: COLORS.line, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, color: '#1a1a2e' }}
                />
              </View>
              <Button title={tr('profile_cta')} icon="arrow-forward" size="lg" loading={savingProfile} onPress={submitProfile} style={{ marginTop: 28, alignSelf: 'center' }} />
            </View>
          )}

          {cur === 'welcome' && (
            <View style={{ alignItems: 'center' }}>
              <EntranceView style={{ marginBottom: 6 }}>
                <Image source={ART.coins} style={{ width: 168, height: 162, resizeMode: 'contain' }} />
              </EntranceView>
              <Text style={titleStyle}>{tr('s1_title', { name: displayName })}</Text>
              <Text style={bodyStyle}>{tr('s1_body')}</Text>
              <View style={{ marginTop: 22, alignItems: 'center', backgroundColor: '#fff8e8', borderRadius: 24, paddingVertical: 22, paddingHorizontal: 40, borderWidth: 1, borderColor: '#f3e2b8' }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#b8860b', textTransform: 'uppercase', letterSpacing: 1 }}>{tr('s1_balance')}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
                  {balance != null
                    ? <CountUp to={balance} duration={1100} style={{ fontSize: 52, fontWeight: '900', color: '#1a1a2e' }} />
                    : <Text style={{ fontSize: 52, fontWeight: '900', color: '#1a1a2e' }}>…</Text>}
                  <Feet size={40} />
                </View>
              </View>
              <Button title={tr('s1_cta')} icon="sparkles" size="lg" onPress={goNext} style={{ marginTop: 28, alignSelf: 'center' }} />
            </View>
          )}

          {cur === 'search' && (
            <View style={{ alignItems: 'center' }}>
              <EntranceView style={{ marginBottom: 10 }}>
                <Image source={ART.capture} style={{ width: 150, height: 150, resizeMode: 'contain' }} />
              </EntranceView>
              <Text style={titleStyle}>{tr('s2_title')}</Text>
              <Text style={bodyStyle}>{tr('s2_body')}</Text>

              {/* Champ + bouton empilés. Le bouton Search gère seul le chargement,
                  et ouvre directement la popup de capture quand un mot est trouvé. */}
              <View style={{ width: '100%', maxWidth: 440, marginTop: 26 }}>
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
                    height: 56, backgroundColor: '#fff', borderRadius: 28, paddingHorizontal: 24,
                    fontSize: 19, textAlign: 'center', color: COLORS.jiayou, fontWeight: '600',
                    shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.1, shadowRadius: 20, elevation: 4,
                  }}
                />
                <Button icon="search" title={tr('s2_search')} onPress={doSearch} loading={searching} size="lg" fullWidth style={{ marginTop: 12 }} />
              </View>

              {/* Une seule ligne d'aide : exemple au départ, sinon message « aucun mot ». */}
              <View style={{ marginTop: 16, minHeight: 22, justifyContent: 'center' }}>
                {!searching && searched && !result ? (
                  <Text style={{ color: COLORS.muted, textAlign: 'center', fontSize: 14 }}>{tr('s2_none')}</Text>
                ) : !searched ? (
                  <Text style={{ color: COLORS.mutedLight, textAlign: 'center', fontSize: 14 }}>{tr('s2_example')}</Text>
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

          {cur === 'quiz' && (
            <View style={{ alignItems: 'center' }}>
              <EntranceView style={{ marginBottom: 6 }}>
                <Image source={ART.learn} style={{ width: 132, height: 128, resizeMode: 'contain' }} />
              </EntranceView>
              <Text style={titleStyle}>{tr('s4_title')}</Text>
              <Text style={bodyStyle}>{tr('s4_body')}</Text>

              {/* Réglages de quiz pré-remplis et verrouillés (look de la popup réelle). */}
              <View style={{ width: '100%', maxWidth: 440, marginTop: 22, backgroundColor: '#fff', borderRadius: 20, padding: 20, shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.08, shadowRadius: 24, elevation: 4 }}>
                <Text style={{ fontSize: 20, fontWeight: '700', color: '#1a1a2e', marginBottom: 6 }}>{t('qz_settings')}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 16 }}>
                  <Ionicons name="barbell" size={14} color={COLORS.jiayou} />
                  <Text style={{ fontSize: 13.5, color: COLORS.muted }} numberOfLines={1}>
                    {t('qz_training_on')} <Text style={{ fontWeight: '700', color: '#1a1a2e' }}>{tr('s3_starter_title')}</Text>
                  </Text>
                </View>

                {/* Mode : tuiles verrouillées (le mode par défaut est pré-sélectionné). */}
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#555', letterSpacing: 0.5, marginBottom: 10 }}>{t('qz_mode')}</Text>
                <View pointerEvents="none" style={{ flexDirection: 'row', gap: 10, marginBottom: 20 }}>
                  {(learningZh
                    ? [{ v: 'pinyin', title: t('qz_pinyin'), icon: 'text' }, { v: 'character', title: t('qz_characters'), icon: 'language' }, { v: 'reading', title: t('qz_reading'), icon: 'book' }]
                    : [{ v: 'word', title: t('qz_mode_write'), icon: 'create' }, { v: 'reading', title: t('qz_reading'), icon: 'book' }]
                  ).map((m) => {
                    const active = m.v === (learningZh ? 'pinyin' : 'word');
                    return (
                      <View key={m.v} style={{ flex: 1, borderRadius: 999, borderWidth: 2, paddingVertical: 12, paddingHorizontal: 4, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 5, borderColor: active ? COLORS.jiayou : '#e0e0e0', backgroundColor: active ? '#e8f0ff' : '#fff', opacity: active ? 1 : 0.45 }}>
                        <Ionicons name={m.icon} size={15} color={active ? COLORS.jiayou : '#888'} />
                        <Text numberOfLines={1} style={{ fontWeight: '700', fontSize: 13.5, color: active ? COLORS.jiayou : '#1a1a2e' }}>{m.title}</Text>
                      </View>
                    );
                  })}
                </View>

                {/* Nombre de mots : figé à 10. */}
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#555', letterSpacing: 0.5, marginBottom: 10 }}>{t('qz_num_words')}</Text>
                <View style={{ alignItems: 'center', backgroundColor: '#f6f8fc', borderRadius: 14, paddingVertical: 14, marginBottom: 20 }}>
                  <Text style={{ fontSize: 28, fontWeight: '900', color: COLORS.jiayou }}>10</Text>
                  <Text style={{ fontSize: 12, color: COLORS.muted, fontWeight: '600' }}>{tr('words')}</Text>
                </View>

                <Button
                  title={seeding ? tr('s4_loading') : t('qz_start_quiz_btn')}
                  icon="rocket"
                  size="lg"
                  fullWidth
                  loading={seeding}
                  onPress={startFirstQuiz}
                />
              </View>
            </View>
          )}

          {cur === 'celebrate' && (
            <View style={{ alignItems: 'center' }}>
              <EntranceView style={{ marginBottom: 20 }}>
                <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: '#fff3cd', alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="trophy" size={48} color="#f5b301" />
                </View>
              </EntranceView>
              <Text style={titleStyle}>{tr('s5_title')}</Text>
              <Text style={bodyStyle}>{tr('s5_body')}</Text>

              {/* Résultat du quiz + prime gagnée (compteurs animés). */}
              {quizResult ? (
                <EntranceView delay={240} style={{ marginTop: 22, alignItems: 'center', backgroundColor: '#fff8e8', borderRadius: 20, paddingVertical: 18, paddingHorizontal: 34, borderWidth: 1, borderColor: '#f3e2b8' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
                    <CountUp to={quizResult.correct} duration={900} style={{ fontSize: 38, fontWeight: '900', color: '#1a1a2e' }} />
                    <Text style={{ fontSize: 38, fontWeight: '900', color: '#1a1a2e' }}>/{quizResult.total}</Text>
                  </View>
                  <Text style={{ fontSize: 12, color: '#b8860b', fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 2 }}>{tr('s5_score_label')}</Text>
                  {quizResult.coins > 0 ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 }}>
                      <CountUp to={quizResult.coins} duration={900} format={(n) => `+${n}`} style={{ color: '#b8860b', fontWeight: '900', fontSize: 26 }} />
                      <Feet size={26} />
                    </View>
                  ) : null}
                </EntranceView>
              ) : null}

              <Button title={tr('s5_cta')} icon="rocket" size="lg" loading={finishing} onPress={finish} style={{ marginTop: 30, alignSelf: 'center' }} />
            </View>
          )}
        </ScrollView>
        )}
      </Animated.View>

      {/* Barre d'onglets qui se dévoile étape par étape (masquée pendant le quiz
          actif : le clavier la couvrirait et elle réduirait la place du quiz). */}
      {barVisible && !quizCfg ? <PreviewTabBar cur={cur} insets={insets} t={t} /> : null}

      {/* Confettis de célébration sur la dernière étape (au-dessus du contenu). */}
      {cur === 'celebrate' ? <Confetti /> : null}

      {/* Sélecteur de pays (étape profile). */}
      <CountryPicker
        visible={picking}
        selected={country}
        query={countryQuery}
        setQuery={setCountryQuery}
        onPick={(code) => { setCountry(code); setPicking(false); setCountryQuery(''); }}
        onClose={() => { setPicking(false); setCountryQuery(''); }}
        t={t}
        insets={insets}
      />
    </View>
  );
}

// Sélecteur de pays plein écran (Modal), aligné sur l'ancien onboarding.
function CountryPicker({ visible, selected, query, setQuery, onPick, onClose, t, insets }) {
  const filtered = query.trim()
    ? COUNTRIES.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()))
    : COUNTRIES;
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} transparent={false}>
      <View style={{ flex: 1, backgroundColor: '#fff', paddingTop: insets.top + 8, paddingHorizontal: 18 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <Pressable onPress={onClose} hitSlop={10}>
            <Ionicons name="arrow-back" size={22} color="#1a1a2e" />
          </Pressable>
          <Text style={{ fontSize: 17, fontWeight: '700', color: '#1a1a2e' }}>{t('ob_select_country')}</Text>
        </View>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('ob_search_country')}
          placeholderTextColor={COLORS.mutedLight}
          autoFocus
          style={{ borderWidth: 1.5, borderColor: COLORS.line, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16, color: '#1a1a2e', marginBottom: 10 }}
        />
        <FlatList
          data={filtered}
          keyExtractor={(c) => c.code}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: insets.bottom + 12 }}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => onPick(item.code)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: '#f0f0f3' }}
            >
              <Text style={{ fontSize: 20 }}>{flagEmoji(item.code)}</Text>
              <Text style={{ fontSize: 15, color: '#1a1a2e', flex: 1 }}>{item.name}</Text>
              {selected === item.code ? <Ionicons name="checkmark" size={18} color={COLORS.jiayou} /> : null}
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
}

// ── Aperçu de la barre d'onglets, révélée progressivement ────────────────────
// Miroir de src/components/TabBar.js (ordre + icônes). Chaque onglet apparaît à
// son étape (revealKey) ; l'onglet introduit à l'étape courante est mis en avant.
const PREVIEW_TABS = [
  { key: 'store', tkey: 'nav_store', lib: Ionicons, icon: 'storefront', revealKey: 'packs' },
  { key: 'collection', tkey: 'nav_collection', lib: MaterialCommunityIcons, icon: 'notebook', revealKey: 'celebrate' },
  { key: 'add', char: '加', label: 'Jiayou', revealKey: 'search' },
  { key: 'quiz', tkey: 'nav_quiz', lib: MaterialCommunityIcons, icon: 'pencil-box', revealKey: 'quiz' },
  { key: 'duels', tkey: 'nav_duels', lib: Ionicons, icon: 'game-controller', revealKey: 'celebrate' },
];
const ACTIVE_BY_CUR = { search: 'add', packs: 'store', quiz: 'quiz', celebrate: 'duels' };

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

function PreviewTabBar({ cur, insets, t }) {
  const activeKey = ACTIVE_BY_CUR[cur] || null;
  const bottomPad = insets.bottom > 0 ? insets.bottom + 6 : 12;
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#ececf0', paddingTop: 8, paddingBottom: bottomPad }}>
      <View style={{ flexDirection: 'row', alignSelf: 'center', width: '100%', maxWidth: 560, paddingHorizontal: 6 }}>
        {PREVIEW_TABS.map((tab) => {
          const revealed = orank(cur) >= orank(tab.revealKey);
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

// Stepper placé dans le header (fond bleu) à la place du chip de plan.
function HeaderStepper({ stepIdx, total }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {Array.from({ length: total }).map((_, i) => (
        <View
          key={i}
          style={{
            height: 6, borderRadius: 20,
            width: i === stepIdx ? 20 : 6,
            backgroundColor: i <= stepIdx ? '#fff' : 'rgba(255,255,255,0.4)',
          }}
        />
      ))}
    </View>
  );
}

const titleStyle = { fontSize: 26, fontWeight: '800', color: '#1a1a2e', textAlign: 'center', marginBottom: 12 };
const bodyStyle = { fontSize: 16, color: '#4b5565', lineHeight: 24, textAlign: 'center' };
