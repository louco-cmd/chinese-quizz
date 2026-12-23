import { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable, TextInput, ScrollView, ActivityIndicator, Animated, Modal, FlatList, Easing, useWindowDimensions, Keyboard, Platform, Image } from 'react-native';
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
import AddWordScreen from './AddWordScreen';
import NavBarLottie from '../components/NavBarLottie';
import WordCountSlider from '../components/quiz/WordCountSlider';
import { COLORS, SHADOW_CARD } from '../theme';
import { useT } from '../i18n';

// ════════════════════════════════════════════════════════════════════════════
//  ONBOARDING + TUTORIEL ÉLÈVE FUSIONNÉS — une seule histoire interactive.
//  Étapes (clé) : profile (nom, optionnelle) → welcome (solde) → search (capture
//  你好, -3 ₵) → packs (communauté) → quiz (vrai moteur sur 10 mots) → celebrate.
//  Quand `collectProfile`, l'étape 1 saisit le nom et appelle completeOnboarding.
//  Copie trilingue locale (EN/FR/ZH).
// ════════════════════════════════════════════════════════════════════════════

const STRINGS = {
  en: {
    profile_title: 'Welcome to Jiayou!',
    profile_body: 'Let’s get you set up. What should we call you?',
    profile_welcome: 'Welcome to Jiayou',
    profile_name_label: 'Your name',
    profile_name_ph: 'Your name…',
    profile_cta: 'Let’s start',
    profile_name_required: 'Please enter your name.',
    s1_title: 'Hello {name}',
    s1_body: 'Here are some coins to start playing.',
    s1_balance: 'You received a transfer',
    s1_gift: 'Welcome gift 🎁',
    s1_cta: 'Accept the coins',
    s1_disclaimer: 'Coins are never related to real money',
    s2_title: 'Build your word collection',
    s2_body: 'Jiayou helps you build your own word database. Search a word, capture it, and start collecting.',
    s2_hint: 'Tap to search',
    s2_search: 'Search',
    s2_capture_title: 'Capture your first word!',
    s2_hint: 'Search to continue',
    s2_capture: 'Capture',
    s2_searching: 'Searching…',
    s2_none: 'Try another spelling, e.g. “nihao”.',
    s2_example: 'Try “nihao” — it becomes 你好 ✨',
    s2_reopen: 'Review {word}',
    s3_title: 'Our JiaStore',
    s3_body: 'Share and receive word packs with the community.',
    s3_packs: 'Most popular packs',
    s3_cta: 'Got it',
    s3_starter_title: 'Your starter pack',
    s3_starter_sub: '10 essential words to begin',
    s3_starter_cta: 'Capture it',
    s3_starter_free: 'Free',
    s4_title: 'Make them stick! 🧠',
    s4_body: '10 words captured. Ace a quick quiz to lock them in.',
    s4_cta: 'Start my first quiz',
    s4_loading: 'Preparing your words…',
    s5_title: 'You\u2019re all set! 🎉',
    s5_body: 'Your coins are growing. Keep learning!',
    s5_cta: 'Enter Jiayou',
    s5_score_label: 'correct answers',
    s5_earned: 'earned',
    words: 'words',
    friend: 'friend',
  },
  fr: {
    profile_title: 'Bienvenue sur Jiayou !',
    profile_welcome: 'Bienvenue sur Jiayou',
    profile_body: 'Faisons connaissance. Comment doit-on t’appeler ?',
    profile_name_label: 'Ton nom',
    profile_name_ph: 'Ton nom…',
    profile_cta: 'C’est parti',
    profile_name_required: 'Entre ton nom.',
    s1_title: 'Bonjour {name}',
    s1_body: 'Voici des pièces pour commencer à jouer.',
    s1_balance: 'Tu as reçu un transfert',
    s1_gift: 'Cadeau de bienvenue 🎁',
    s1_cta: 'Accepter les pièces',
    s1_disclaimer: 'Les pièces ne sont jamais liées à de l’argent réel',
    s2_title: 'Construis ta collection de mots',
    s2_body: 'Jiayou t’aide à bâtir ta propre base de mots. Cherche un mot, capture-le, et commence ta collection.',
    s2_hint: 'Tape pour chercher',
    s2_search: 'Chercher',
    s2_capture_title: 'Capture ton premier mot !',
    s2_hint: 'Cherche pour continuer',
    s2_capture: 'Capturer',
    s2_searching: 'Recherche…',
    s2_none: 'Essaie une autre orthographe, ex. « nihao ».',
    s2_example: 'Essaie « nihao » — ça devient 你好 ✨',
    s2_reopen: 'Revoir {word}',
    s3_title: 'Notre JiaStore',
    s3_body: 'Partage et reçois des packs de mots avec la communauté.',
    s3_packs: 'Les packs les plus populaires',
    s3_cta: 'Compris',
    s3_starter_title: 'Ton pack de démarrage',
    s3_starter_sub: '10 mots essentiels pour commencer',
    s3_starter_cta: 'Capturer',
    s3_starter_free: 'Offert',
    s4_title: 'Grave-les dans ta tête ! 🧠',
    s4_body: '10 mots capturés. Un petit quiz et ils sont à toi.',
    s4_cta: 'Lancer mon premier quiz',
    s4_loading: 'Préparation de tes mots…',
    s5_title: 'Tu es prêt ! 🎉',
    s5_body: 'Tes pièces grimpent. Continue d\u2019apprendre !',
    s5_cta: 'Entrer sur Jiayou',
    s5_score_label: 'bonnes réponses',
    s5_earned: 'gagnés',
    words: 'mots',
    friend: 'toi',
  },
  zh: {
    profile_title: '欢迎来到 Jiayou！',
    profile_welcome: '欢迎来到加油',
    profile_body: '先来认识一下。我们该怎么称呼你？',
    profile_name_label: '你的名字',
    profile_name_ph: '你的名字…',
    profile_cta: '开始吧',
    profile_name_required: '请输入你的名字。',
    s1_title: '你好 {name}',
    s1_body: '送你一些金币，开始畅玩吧。',
    s1_balance: '你收到一笔转账',
    s1_gift: '欢迎礼物 🎁',
    s1_cta: '收下金币',
    s1_disclaimer: '金币与真实货币无关',
    s2_title: '建立你的词库',
    s2_body: 'Jiayou 帮你建立自己的词库。搜索一个词，收集它，开始你的收藏。',
    s2_hint: '点击搜索',
    s2_search: '搜索',
    s2_capture_title: '收集你的第一个词！',
    s2_hint: '搜索以继续',
    s2_capture: '收集',
    s2_searching: '搜索中…',
    s2_none: '换个拼写试试，例如 “nihao”。',
    s2_example: '试试 “nihao” — 会变成 你好 ✨',
    s2_reopen: '查看 {word}',
    s3_title: '我们的 JiaStore',
    s3_body: '与社区分享和接收词包。',
    s3_packs: '最受欢迎的词包',
    s3_cta: '明白了',
    s3_starter_title: '你的入门词包',
    s3_starter_sub: '10 个入门必备词',
    s3_starter_cta: '收集',
    s3_starter_free: '免费',
    s4_title: '把它们记牢！🧠',
    s4_body: '已收集 10 个词。来个小测验，一举记住它们。',
    s4_cta: '开始我的第一个测验',
    s4_loading: '正在准备你的词…',
    s5_title: '一切就绪！🎉',
    s5_body: '金币在增长。继续学习吧！',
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
  const { width: screenW, height: screenH } = useWindowDimensions();
  const scrollRef = useRef(null);
  // Hauteur du clavier (JS, cross-platform) : sur Android la fenêtre ne se redimensionne
  // pas forcément → on ajoute cette hauteur en marge basse pour pouvoir scroller le champ
  // au-dessus du clavier (sinon « Your tagline » reste caché).
  const [kbHeight, setKbHeight] = useState(0);
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s = Keyboard.addListener(showEvt, (e) => setKbHeight(e?.endCoordinates?.height || 0));
    const h = Keyboard.addListener(hideEvt, () => setKbHeight(0));
    return () => { s.remove(); h.remove(); };
  }, []);
  // Quand le clavier s'ouvre sur l'étape profil, on remonte la fin du formulaire
  // (le champ « tagline » est le dernier) au-dessus du clavier.
  useEffect(() => {
    if (kbHeight > 0 && cur === 'profile') {
      const id = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
      return () => clearTimeout(id);
    }
  }, [kbHeight, cur]);
  // Intro : fond tout bleu = couleur du logo → cercle camouflé. Un laser détoure le logo
  // (liseret blanc tracé progressivement le long du contour, mené par un point lumineux).
  // Puis le logo rejoint sa place en haut sur le fond bleu, et enfin le fond se dissout
  // proprement vers la page blanche (le logo d'intro et celui de la page coïncident).
  const laser = useRef(new Animated.Value(0)).current;     // tracé du liseret (laser)
  const introAnim = useRef(new Animated.Value(0)).current; // 0 = splash, 1 = formulaire
  const [introPlaying, setIntroPlaying] = useState(true);
  useEffect(() => {
    if (cur !== 'profile') { setIntroPlaying(false); return; }
    const anim = Animated.sequence([
      Animated.delay(480),
      // le laser détoure le logo (tracé circulaire progressif)
      Animated.timing(laser, { toValue: 1, duration: 1000, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.delay(260),
      // le logo rejoint sa place (sur fond bleu), puis le fond se dissout vers la page
      Animated.timing(introAnim, { toValue: 1, duration: 760, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
    ]);
    anim.start(({ finished }) => { if (finished) setIntroPlaying(false); });
    return () => anim.stop();
  }, []);
  // Position réelle du logo de la page (mesurée dans la fenêtre) → cible exacte où le
  // logo d'intro doit atterrir, pour qu'il se pose pile dessus (sinon il se base sur une
  // estimation fausse car le logo est sous le Header).
  const formLogoRef = useRef(null);
  const [logoBox, setLogoBox] = useState(null);
  const measureFormLogo = () => {
    requestAnimationFrame(() => {
      formLogoRef.current?.measureInWindow?.((x, y, w, h) => { if (w && h) setLogoBox({ x, y, w, h }); });
    });
  };
  const introTX = logoBox ? (logoBox.x + logoBox.w / 2) - screenW / 2 : 0;
  const introTY = logoBox ? (logoBox.y + logoBox.h / 2) - screenH / 2 : -screenH * 0.26;
  const introS = logoBox ? logoBox.w / 150 : 0.48;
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

  // Étape coins : les pièces « glissent » de l'encart vers le header avant l'étape
  // suivante → l'utilisateur remarque l'apparition du solde dans le header.
  const coinFly = useRef(new Animated.Value(0)).current;
  const [flying, setFlying] = useState(false);
  const flyFromTo = useRef({ sx: 0, sy: 0, ex: 0, ey: 0 });
  const cardCoinRef = useRef(null);
  function acceptCoins() {
    const ex = screenW - 44;        // centre approx. de la pièce dans le header (droite)
    const ey = insets.top + 32;
    const launch = (sx, sy) => {
      flyFromTo.current = { sx, sy, ex, ey };
      coinFly.setValue(0);
      setFlying(true);
      Animated.timing(coinFly, { toValue: 1, duration: 640, easing: Easing.in(Easing.cubic), useNativeDriver: true })
        .start(() => { setFlying(false); goNext(); });
    };
    const node = cardCoinRef.current;
    if (node?.measureInWindow) node.measureInWindow((x, y, w, h) => launch(x + w / 2, y + h / 2));
    else launch(screenW / 2 - 60, screenH * 0.42);
  }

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
    // Dernier clic « Enter Jiayou » : pas de haptic ni de son (le succès a déjà été
    // joué à l'arrivée sur l'étape celebrate) → entrée dans l'app en douceur.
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
      const first = (d.results || [])[0] || null;
      setResult(first);
      if (first) setShowCapture(true); // ouvre directement la popup de capture
    } catch { setResult(null); } finally { setSearching(false); }
  }

  // Étape capture = la VRAIE home (AddWordScreen) embarquée → mêmes interactions.
  // Capture du 1er mot : la carte GLISSE vers l'emplacement de l'onglet Collection
  // (qui apparaît alors), puis on bascule sur le JiaStore (étape packs).
  const capturedOnceRef = useRef(false);
  // Onglets « forcés visibles » en avance de phase (le tag apparaît dans le menu
  // AVANT que la page correspondante ne charge → transition lisible en 2 temps).
  const [revealedTabs, setRevealedTabs] = useState([]);
  const revealTab = (...keys) => setRevealedTabs((prev) => Array.from(new Set([...prev, ...keys])));
  const cardFly = useRef(new Animated.Value(0)).current;
  const [flyCard, setFlyCard] = useState(null); // { chinese, pinyin } | null
  function refreshBalance() { getMe().then((m) => setBalance(m?.balance ?? null)).catch(() => {}); }

  // Avance en 2 temps : (1) le(s) onglet(s) de l'étape suivante apparaît/apparaissent
  // dans le menu ; (2) après une pause, la page charge. tabsFor = clés d'onglets dont
  // le revealKey == étape suivante.
  function stagedGoNext(delay = 820) {
    const nextIdx = Math.min(STEP_KEYS.length - 1, stepIdx + 1);
    const nextKey = STEP_KEYS[nextIdx];
    const keys = PREVIEW_TABS.filter((tb) => tb.revealKey === nextKey).map((tb) => tb.key);
    fxTap();
    if (keys.length) { revealTab(...keys); setTimeout(() => setStepIdx(nextIdx), delay); }
    else setStepIdx(nextIdx);
  }

  // Capture du 1er mot → séquence claire : la carte glisse vers l'onglet Collection
  // (qui apparaît), pause, puis l'onglet JiaStore apparaît, pause, et la page packs
  // charge. On laisse respirer entre chaque temps.
  function handleCaptured(w) {
    refreshBalance();
    if (capturedOnceRef.current) return;
    capturedOnceRef.current = true;
    fxSuccess();
    revealTab('collection'); // Temps 1 : l'onglet Collection pop → la carte y atterrit
    setFlyCard({ chinese: w?.chinese || '', pinyin: w?.pinyin || '' });
    cardFly.setValue(0);
    Animated.timing(cardFly, { toValue: 1, duration: 820, easing: Easing.inOut(Easing.cubic), useNativeDriver: true })
      .start(() => {
        setFlyCard(null);
        setTimeout(() => {
          revealTab('store');            // Temps 2 : l'onglet JiaStore apparaît…
          fxTap();
          setTimeout(() => goNext(), 820); // …puis la page packs charge.
        }, 700);
      });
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
      stagedGoNext(); // l'onglet Quiz apparaît, puis la page quiz charge
    } catch { stagedGoNext(); } finally { setCapturingStarter(false); }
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
              onComplete={(r) => { setQuizResult(r || null); setQuizCfg(null); fxSuccess(); getMe().then((m) => setBalance(m?.balance ?? null)).catch(() => {}); stagedGoNext(); }}
              onExit={() => setQuizCfg(null)}
            />
          </View>
        ) : cur === 'search' ? (
          // Étape capture = la VRAIE home (AddWordScreen) embarquée sous le Header :
          // même barre de recherche, même carrousel, même capture. On avance dès la
          // première capture (onHomeCapture).
          <View style={{ flex: 1 }}>
            <AddWordScreen
              onBalanceChanged={refreshBalance}
              onCaptured={handleCaptured}
              onboarding
              initialQuery="nihao"
              subtitle={tr('s2_capture_title')}
              hint={tr('s2_hint')}
            />
          </View>
        ) : cur === 'packs' ? (
          // Grille 2 colonnes (comme avant) avec fondu au blanc, sans scroll.
          // Seul le pack de démarrage a un bouton « capture to continue ».
          <View style={{ flex: 1, paddingTop: 16, paddingHorizontal: 22, paddingBottom: tabBarH + 8 }}>
            <View style={{ alignItems: 'center' }}>
              <Text style={[titleStyle, { fontSize: 24, marginBottom: 6 }]}>{tr('s3_title')}</Text>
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
                  return <PackCard pack={item} onPress={() => {}} fill />;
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
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{ flexGrow: 1, paddingTop: 24, paddingHorizontal: 26, paddingBottom: (barVisible ? 110 : 28 + insets.bottom) + (cur === 'profile' && kbHeight > 0 ? kbHeight + 24 : 0), justifyContent: cur === 'profile' ? 'flex-start' : 'center' }}
          keyboardShouldPersistTaps="handled"
        >
          {cur === 'profile' && (
            <Animated.View style={{ alignItems: 'center', opacity: introAnim.interpolate({ inputRange: [0.5, 1], outputRange: [0, 1] }) }}>
              {/* Logo à la place des titres (reçoit le logo du splash qui rétrécit). */}
              <Image ref={formLogoRef} onLayout={measureFormLogo} source={require('../../assets/logo-jiayou.png')} style={{ width: 72, height: 72, marginTop: 4, marginBottom: 6 }} resizeMode="contain" />
              <View style={{ width: '100%', maxWidth: 420, marginTop: 10 }}>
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
                  onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60)}
                  maxLength={100}
                  placeholder={t('ob_tagline_ph')}
                  placeholderTextColor={COLORS.mutedLight}
                  style={{ borderWidth: 1.5, borderColor: COLORS.line, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, color: '#1a1a2e' }}
                />
              </View>
              <Button title={tr('profile_cta')} icon="arrow-forward" size="lg" loading={savingProfile} onPress={submitProfile} style={{ marginTop: 28, alignSelf: 'center' }} />
            </Animated.View>
          )}

          {cur === 'welcome' && (
            <View style={{ alignItems: 'center' }}>
              <Text style={titleStyle}>{tr('s1_title', { name: displayName })}</Text>
              <Text style={bodyStyle}>{tr('s1_body')}</Text>

              {/* Encart solde facon hero Bank : carte en dégradé bleu, grosse pièce +
                  nombre blanc qui compte, badge « cadeau de bienvenue » → entraînant. */}
              <EntranceView style={{ width: '100%', maxWidth: 340, marginTop: 26 }}>
                <View style={{ borderRadius: 28, overflow: 'hidden', shadowColor: COLORS.jiayou, shadowOffset: { width: 0, height: 14 }, shadowOpacity: 0.3, shadowRadius: 26, elevation: 10 }}>
                  <LinearGradient
                    colors={['#5b8bff', COLORS.jiayou, '#2f52d6']}
                    start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                    style={{ paddingTop: 22, paddingBottom: 24, paddingHorizontal: 24, alignItems: 'center' }}
                  >
                    <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '800', letterSpacing: 1.5, textTransform: 'uppercase' }}>{tr('s1_balance')}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 }}>
                      <View ref={cardCoinRef} collapsable={false} style={{ opacity: flying ? 0 : 1 }}>
                        <Feet size={52} />
                      </View>
                      {balance != null
                        ? <CountUp to={balance} duration={1200} style={{ fontSize: 60, fontWeight: '900', color: '#fff', letterSpacing: -1 }} />
                        : <Text style={{ fontSize: 60, fontWeight: '900', color: '#fff' }}>…</Text>}
                    </View>
                  </LinearGradient>
                </View>
              </EntranceView>

              <Button title={tr('s1_cta')} size="lg" disabled={flying} onPress={acceptCoins} style={{ marginTop: 28, alignSelf: 'center' }} />
            </View>
          )}

          {cur === 'quiz' && (
            <View style={{ alignItems: 'center' }}>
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

                {/* Nombre de mots : même slider que la vraie popup, mais verrouillé à
                    10 (pointerEvents none → non draggable). */}
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#555', letterSpacing: 0.5, marginBottom: 10 }}>{t('qz_num_words')}</Text>
                <View pointerEvents="none" style={{ marginBottom: 20 }}>
                  <WordCountSlider value={10} onChange={() => {}} />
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

      {/* Étape profile : le chat endormi de la nav-bar (navbar-char), posé sur le
          bord bas de l'écran — même perso que la home. pointerEvents none. */}
      {cur === 'profile' ? (
        // Mesuré au rendu : dans la lottie 500×500, le chat (ombre comprise) va de
        // y=209 à 348. À size=320 (échelle 0.64) les pattes sont à 223px du haut →
        // 97px de vide sous la boîte. bottom = insets.bottom + 6 − 97 pose les pattes
        // juste au-dessus de la barre gestuelle.
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom - 91, alignItems: 'center' }}>
          <View style={{ width: 320, height: 320 }}>
            <NavBarLottie size={320} />
          </View>
        </View>
      ) : null}

      {/* Intro : fond bleu = couleur du logo (camouflage) → un laser détoure le logo
          (liseret tracé progressivement) → le logo rejoint sa place, puis le fond bleu
          se dissout proprement vers la page blanche. */}
      {cur === 'profile' && introPlaying ? (
        <Animated.View
          pointerEvents={introPlaying ? 'auto' : 'none'}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 100, alignItems: 'center', justifyContent: 'center' }}
        >
          {/* fond bleu plein, teinte exacte du logo → cercle invisible au départ ;
              se dissout seulement en toute fin (après que le logo a rejoint sa place) */}
          <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#0b6ffd', opacity: introAnim.interpolate({ inputRange: [0, 0.55, 1], outputRange: [1, 1, 0] }) }} />
          {/* bloc logo + liseret : se déplace et rétrécit vers le haut sur le fond bleu,
              puis se pose pile sur le logo de la page (position/taille mesurées) */}
          <Animated.View
            style={{
              width: 158, height: 158, alignItems: 'center', justifyContent: 'center',
              transform: [
                { translateX: introAnim.interpolate({ inputRange: [0, 0.55, 1], outputRange: [0, introTX, introTX] }) },
                { translateY: introAnim.interpolate({ inputRange: [0, 0.55, 1], outputRange: [0, introTY, introTY] }) },
                { scale: introAnim.interpolate({ inputRange: [0, 0.55, 1], outputRange: [1, introS, introS] }) },
              ],
            }}
          >
            {/* anneau blanc final (dessous) ; s'efface quand le fond se dissout vers la page */}
            <Animated.View style={{ position: 'absolute', left: 1, top: 1, width: 156, height: 156, borderRadius: 78, borderWidth: 5, borderColor: '#fff', opacity: introAnim.interpolate({ inputRange: [0.55, 0.82], outputRange: [1, 0] }) }} />
            {/* caches = demi-plans bleus de la taille du cercle → ils tournent autour de
                LEUR PROPRE centre (= centre du cercle), donc pas de transformOrigin fragile.
                Ensemble ils masquent l'anneau au départ, puis le révèlent en tournant.
                La tête du laser est ENFANT du cache → elle est collée pile au bord de coupe
                (le point ne se détache plus du trait). On passe du cache droit (1re moitié)
                au cache gauche (2e moitié) à mi-parcours. */}
            <Animated.View style={{ position: 'absolute', left: 0, top: 0, width: 158, height: 158, opacity: introAnim.interpolate({ inputRange: [0.3, 0.5], outputRange: [1, 0] }), transform: [{ rotate: laser.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '180deg', '180deg'] }) }] }}>
              <View style={{ position: 'absolute', left: 79, top: 0, width: 79, height: 158, backgroundColor: '#0b6ffd' }} />
              {/* tête, au point haut du bord (79,0) → suit le tracé pendant la 1re moitié */}
              <Animated.View pointerEvents="none" style={{ opacity: laser.interpolate({ inputRange: [0, 0.02, 0.48, 0.5], outputRange: [0, 1, 1, 0] }) }}>
                <View style={{ position: 'absolute', left: 67, top: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.26)' }} />
                <View style={{ position: 'absolute', left: 76, top: 0, width: 6, height: 6, borderRadius: 3, backgroundColor: '#fff' }} />
                <View style={{ position: 'absolute', left: 73, top: -6, width: 12, height: 12, borderRadius: 6, backgroundColor: '#fff', shadowColor: '#fff', shadowOpacity: 0.95, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } }} />
              </Animated.View>
            </Animated.View>
            <Animated.View style={{ position: 'absolute', left: 0, top: 0, width: 158, height: 158, opacity: introAnim.interpolate({ inputRange: [0.3, 0.5], outputRange: [1, 0] }), transform: [{ rotate: laser.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '0deg', '180deg'] }) }] }}>
              <View style={{ position: 'absolute', left: 0, top: 0, width: 79, height: 158, backgroundColor: '#0b6ffd' }} />
              {/* tête, au point bas du bord (79,158) → suit le tracé pendant la 2e moitié */}
              <Animated.View pointerEvents="none" style={{ opacity: laser.interpolate({ inputRange: [0.5, 0.52, 0.98, 1], outputRange: [0, 1, 1, 0] }) }}>
                <View style={{ position: 'absolute', left: 67, top: 146, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.26)' }} />
                <View style={{ position: 'absolute', left: 76, top: 152, width: 6, height: 6, borderRadius: 3, backgroundColor: '#fff' }} />
                <View style={{ position: 'absolute', left: 73, top: 152, width: 12, height: 12, borderRadius: 6, backgroundColor: '#fff', shadowColor: '#fff', shadowOpacity: 0.95, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } }} />
              </Animated.View>
            </Animated.View>
            {/* logo PAR-DESSUS les caches → les caractères restent visibles pendant le tracé */}
            <Image source={require('../../assets/logo-jiayou.png')} resizeMode="contain" style={{ width: 150, height: 150 }} />
          </Animated.View>
          <Animated.Text style={{ position: 'absolute', top: '62%', color: '#fff', fontSize: 24, fontWeight: '800', letterSpacing: 0.3, opacity: Animated.multiply(laser.interpolate({ inputRange: [0, 0.6], outputRange: [0, 1] }), introAnim.interpolate({ inputRange: [0, 0.25], outputRange: [1, 0] })) }}>
            {tr('profile_welcome')}
          </Animated.Text>
        </Animated.View>
      ) : null}

      {/* Étape coins : disclaimer légal en bas de l'écran. */}
      {cur === 'welcome' ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 24, right: 24, bottom: insets.bottom + 12, alignItems: 'center' }}>
          <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.mutedLight, textAlign: 'center', letterSpacing: 0.3 }}>{tr('s1_disclaimer')}</Text>
        </View>
      ) : null}

      {/* Pièce qui glisse de l'encart vers le header (étape coins). */}
      {flying ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute', left: 0, top: 0, zIndex: 60,
            opacity: coinFly.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateX: coinFly.interpolate({ inputRange: [0, 1], outputRange: [flyFromTo.current.sx - 26, flyFromTo.current.ex - 13] }) },
              { translateY: coinFly.interpolate({ inputRange: [0, 1], outputRange: [flyFromTo.current.sy - 26, flyFromTo.current.ey - 13] }) },
              { scale: coinFly.interpolate({ inputRange: [0, 1], outputRange: [1, 0.5] }) },
            ],
          }}
        >
          <Feet size={52} />
        </Animated.View>
      ) : null}

      {/* Carte capturée qui glisse vers l'onglet Collection (2e sur 5) avant le JiaStore. */}
      {flyCard ? (() => {
        const bottomPad = insets.bottom > 0 ? insets.bottom + 6 : 12;
        const endX = 6 + 1.5 * (screenW - 12) / 5;        // centre de l'onglet Collection
        const endY = screenH - (bottomPad + 32);
        return (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute', left: 0, top: 0, zIndex: 60,
              opacity: cardFly.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
              transform: [
                { translateX: cardFly.interpolate({ inputRange: [0, 1], outputRange: [screenW / 2 - 70, endX - 70] }) },
                { translateY: cardFly.interpolate({ inputRange: [0, 1], outputRange: [screenH * 0.40 - 55, endY - 55] }) },
                { scale: cardFly.interpolate({ inputRange: [0, 1], outputRange: [1, 0.26] }) },
                { rotate: cardFly.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-10deg'] }) },
              ],
            }}
          >
            <View style={{ width: 140, backgroundColor: '#f4f7ff', borderRadius: 18, paddingVertical: 16, paddingHorizontal: 14, alignItems: 'center', borderWidth: 1.5, borderColor: COLORS.jiayou, shadowColor: '#0b1a40', shadowOffset: { width: 0, height: 14 }, shadowOpacity: 0.3, shadowRadius: 22, elevation: 14 }}>
              <Text style={{ fontSize: 36, fontWeight: '800', color: COLORS.jiayou }}>{flyCard.chinese}</Text>
              {flyCard.pinyin ? <Text style={{ fontSize: 13, color: '#6c757d', marginTop: 4 }}>{flyCard.pinyin}</Text> : null}
            </View>
          </Animated.View>
        );
      })() : null}

      {/* Barre d'onglets qui se dévoile étape par étape (masquée pendant le quiz
          actif : le clavier la couvrirait et elle réduirait la place du quiz). */}
      {barVisible && !quizCfg ? <PreviewTabBar cur={cur} insets={insets} t={t} extraRevealed={revealedTabs} /> : null}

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

function PreviewTabBar({ cur, insets, t, extraRevealed = [] }) {
  const activeKey = ACTIVE_BY_CUR[cur] || null;
  const bottomPad = insets.bottom > 0 ? insets.bottom + 6 : 12;
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#ececf0', paddingTop: 8, paddingBottom: bottomPad }}>
      <View style={{ flexDirection: 'row', alignSelf: 'center', width: '100%', maxWidth: 560, paddingHorizontal: 6 }}>
        {PREVIEW_TABS.map((tab) => {
          const revealed = orank(cur) >= orank(tab.revealKey) || extraRevealed.includes(tab.key);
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

const titleStyle = { fontSize: 30, fontWeight: '900', color: '#1a1a2e', textAlign: 'center', marginBottom: 10, letterSpacing: -0.5 };
const bodyStyle = { fontSize: 16.5, color: '#4b5565', lineHeight: 23, textAlign: 'center', fontWeight: '500' };
