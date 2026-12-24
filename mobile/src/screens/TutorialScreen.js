import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { View, Text, Pressable, TextInput, ScrollView, ActivityIndicator, Animated, Modal, FlatList, Easing, useWindowDimensions, Keyboard, Platform, Image } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { COUNTRIES } from '../data/countries';
import { flagEmoji } from '../components/account/EditProfilePopup';
import { completeTutorial, completeOnboarding, getMe, searchWords, getMarketPacks, addStarterWords } from '../api';
import { Button } from '../ui';
import Feet from '../components/Feet';
import { Confetti, CountUp, EntranceView, BouncyIcon } from '../components/quizJuice';
import { fxTap, fxImpact, fxSuccess } from '../onboardingFx';
import { PackCard } from '../components/PackMarket';
import LogoIntro from '../components/LogoIntro';
import CoinBurst from '../components/CoinBurst';
import { centerIn, measureNode } from '../measureNode';
import WordCapturePopup from '../components/WordCapturePopup';
import Header from '../components/Header';
import QuizPlayScreen from './QuizPlayScreen';
import AddWordScreen from './AddWordScreen';
import CollectionScreen from './CollectionScreen';
import NavBarLottie from '../components/NavBarLottie';
import StarterWords from '../components/StarterWords';
import PackOpening from '../components/PackOpening';
import { COLORS, SHADOW_CARD_FLAT } from '../theme';
import { useT } from '../i18n';

// ════════════════════════════════════════════════════════════════════════════
//  ONBOARDING + TUTORIEL ÉLÈVE FUSIONNÉS — une seule histoire interactive.
//  Étapes (clé) : profile (nom, optionnelle) → welcome (solde) → search (capture
//  你好, -3 ₵) → collection (la carte du mot) → packs (communauté) → quiz (vrai moteur sur 10 mots) → celebrate.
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
    sc_title: 'Your collection',
    sc_body: 'Every word you capture lives here. Tap a character to explore it.',
    sc_body_latin: 'Every word you capture lives here. Listen to it, or hide the translation to test yourself.',
    sc_next: 'Next step',
    s3_title: 'Our JiaStore',
    s3_body: 'Share and receive word packs with the community.',
    s3_packs: 'Most popular packs',
    s3_cta: 'Got it',
    s3_starter_title: 'Your starter pack',
    s3_starter_sub: '10 essential words to begin',
    s3_starter_cta: 'Capture it',
    s3_starter_free: 'Free',
    s3_skip: 'Tap to skip',
    s4_title: 'Make them stick! 🧠',
    s4_body: '10 words captured. Ace a quick quiz to lock them in.',
    s4_body_tap: 'Your 10 words are ready. Tap one to hear it, then play!',
    s4_win: 'Coins to win',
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
    sc_title: 'Ta collection',
    sc_body: 'Chaque mot capturé arrive ici. Touche un caractère pour l’explorer.',
    sc_body_latin: 'Chaque mot capturé arrive ici. Écoute-le, ou masque la traduction pour te tester.',
    sc_next: 'Étape suivante',
    s3_title: 'Notre JiaStore',
    s3_body: 'Partage et reçois des packs de mots avec la communauté.',
    s3_packs: 'Les packs les plus populaires',
    s3_cta: 'Compris',
    s3_starter_title: 'Ton pack de démarrage',
    s3_starter_sub: '10 mots essentiels pour commencer',
    s3_starter_cta: 'Capturer',
    s3_starter_free: 'Offert',
    s3_skip: 'Touche pour passer',
    s4_title: 'Grave-les dans ta tête ! 🧠',
    s4_body: '10 mots capturés. Un petit quiz et ils sont à toi.',
    s4_body_tap: 'Tes 10 mots sont prêts. Touche-les pour les écouter, puis joue !',
    s4_win: 'Pièces à gagner',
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
    sc_title: '你的词库',
    sc_body: '你收集的词都在这里。点一个汉字，了解更多。',
    sc_body_latin: '你收集的词都在这里。听一听，或隐藏翻译来测试自己。',
    sc_next: '下一步',
    s3_title: '我们的 JiaStore',
    s3_body: '与社区分享和接收词包。',
    s3_packs: '最受欢迎的词包',
    s3_cta: '明白了',
    s3_starter_title: '你的入门词包',
    s3_starter_sub: '10 个入门必备词',
    s3_starter_cta: '收集',
    s3_starter_free: '免费',
    s3_skip: '点击跳过',
    s4_title: '把它们记牢！🧠',
    s4_body: '已收集 10 个词。来个小测验，一举记住它们。',
    s4_body_tap: '你的 10 个词准备好了。点一点听发音，然后开始玩吧！',
    s4_win: '赢取金币',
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
const FLOW_ORDER = ['profile', 'welcome', 'search', 'collection', 'packs', 'quiz', 'celebrate'];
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
  // Clavier ouvert sur « tagline » (dernier champ) → on le remonte. Surtout pas pour le
  // nom : il est en haut, le scroll le ferait sortir de l'écran.
  const [focused, setFocused] = useState(null); // 'name' | 'tagline' | null
  useEffect(() => {
    if (kbHeight > 0 && focused === 'tagline') {
      const id = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
      return () => clearTimeout(id);
    }
  }, [kbHeight, focused]);
  // Intro (LogoIntro) : le logo se pose sur celui de la page, qui reste masqué jusque-là
  // pour ne jamais voir deux logos ; introAnim fait apparaître les champs.
  const introAnim = useRef(new Animated.Value(0)).current;
  const formLogoRef = useRef(null);
  const [introPlaying, setIntroPlaying] = useState(true);
  const S = STRINGS[lang] || STRINGS.en;
  const tr = (k, vars) => {
    let s = S[k] || STRINGS.en[k] || k;
    if (vars) Object.keys(vars).forEach((v) => { s = s.replace(`{${v}}`, vars[v]); });
    return s;
  };

  // collectProfile figé au montage (évite tout changement d'étapes en cours de route).
  const [withProfile] = useState(collectProfile);
  const STEP_KEYS = withProfile
    ? ['profile', 'welcome', 'search', 'collection', 'packs', 'quiz', 'celebrate']
    : ['welcome', 'search', 'collection', 'packs', 'quiz', 'celebrate'];

  const [stepIdx, setStepIdx] = useState(0);
  const cur = STEP_KEYS[stepIdx];

  // Minuteries des séquences, annulées si l'écran se ferme en cours de route.
  const rootRef = useRef(null);
  const timers = useRef([]);
  const after = (ms, fn) => { timers.current.push(setTimeout(fn, ms)); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // Changement de page en fondu enchaîné : la page courante sort, `apply` change
  // l'état, puis la nouvelle entre (useLayoutEffect plus bas). leavingRef = anti double-tap.
  const fade = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(14)).current;
  const leavingRef = useRef(false);
  const [enterTick, setEnterTick] = useState(0); // relance l'entrée même si la page n'a pas changé
  function transition(apply) {
    if (leavingRef.current) return;
    leavingRef.current = true;
    Keyboard.dismiss();
    const out = { duration: 170, easing: Easing.in(Easing.quad), useNativeDriver: true };
    Animated.parallel([
      Animated.timing(fade, { toValue: 0, ...out }),
      Animated.timing(slide, { toValue: -10, ...out }),
    ]).start(() => { leavingRef.current = false; apply(); setEnterTick((n) => n + 1); });
  }
  function goNext(apply) {
    if (stepIdx >= STEP_KEYS.length - 1) return;
    fxTap();
    transition(() => { apply?.(); setStepIdx(stepIdx + 1); });
  }

  const [me, setMe] = useState(null);
  const [balance, setBalance] = useState(null);
  const [finishing, setFinishing] = useState(false);

  // Étape coins : une gerbe de pièces file vers le solde du header, qui apparaît et se
  // remplit à la première arrivée ; puis on passe à l'étape suivante.
  const [burst, setBurst] = useState(null);        // { from, to } pendant l'animation
  const [accepting, setAccepting] = useState(false);
  const [coinsLanded, setCoinsLanded] = useState(false);
  const [countingBalance, setCountingBalance] = useState(null); // solde qui défile
  const balanceCount = useRef(new Animated.Value(0)).current;
  const cardCoinRef = useRef(null);
  useEffect(() => () => balanceCount.removeAllListeners(), []);
  async function acceptCoins() {
    if (accepting) return;
    setAccepting(true);
    fxImpact();
    const from = (await centerIn(rootRef.current, cardCoinRef.current)) || { x: screenW / 2 - 60, y: screenH * 0.42 };
    // Pièce du chip solde : marge 16 + icône compte (26 ou 30) + écart 16 + padding 14 + demi-pièce.
    setBurst({ from, to: { x: screenW - (onClose ? 80 : 84), y: insets.top + 33 } });
  }
  function onCoinLand(i) {
    fxTap();
    if (i !== 0) return;
    setCoinsLanded(true);
    if (balance == null) return;
    setCountingBalance(0);
    balanceCount.addListener(({ value }) => setCountingBalance(Math.round(value)));
    Animated.timing(balanceCount, { toValue: balance, duration: 520, easing: Easing.out(Easing.quad), useNativeDriver: false })
      .start(() => { balanceCount.removeAllListeners(); setCountingBalance(null); });
  }
  function onCoinsDone() {
    setBurst(null);
    fxSuccess();
    after(650, () => goNext());
  }

  // Étape profile (nom + pays + accroche, comme l'ancien onboarding).
  const [name, setName] = useState(initialName || '');
  const [country, setCountry] = useState(null);
  const [tagline, setTagline] = useState('');
  const [picking, setPicking] = useState(false);
  const [countryQuery, setCountryQuery] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileErr, setProfileErr] = useState('');
  const nameShake = useRef(new Animated.Value(0)).current;

  // Étape search (capture).
  const [query, setQuery] = useState('nihao');
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState(null);
  const [searched, setSearched] = useState(false);
  const [showCapture, setShowCapture] = useState(false);

  // Étape packs.
  const [packs, setPacks] = useState(null);
  const [capturingStarter, setCapturingStarter] = useState(false);
  const [starterWords, setStarterWords] = useState([]); // idem, avec libellés (tuiles)
  const [starterIds, setStarterIds] = useState(null); // 10 mots du pack de démarrage

  // Étape quiz.
  const [seeding, setSeeding] = useState(false);
  const [quizCfg, setQuizCfg] = useState(null);
  const [quizResult, setQuizResult] = useState(null); // { coins, correct, total }

  // Entrée de page. useLayoutEffect : la nouvelle page est invisible dès sa 1re image.
  useLayoutEffect(() => {
    fade.setValue(0); slide.setValue(14);
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(slide, { toValue: 0, friction: 9, tension: 70, useNativeDriver: true }),
    ]).start();
  }, [enterTick]);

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

  // Charge les packs populaires dès l'étape capture → la grille est prête à l'arrivée.
  const packsAsked = useRef(false);
  useEffect(() => {
    if (packsAsked.current || !(cur === 'packs' || ((cur === 'search' || cur === 'collection') && me))) return;
    packsAsked.current = true;
    getMarketPacks({ sort: 'popular', learning: me?.learning_lang || '', native: me?.native_lang || '' })
      .then((d) => setPacks((d.packs || []).filter(isOnboardingPack).slice(0, 8)))
      .catch(() => setPacks([]));
  }, [cur, me]);

  const displayName = (name || me?.name || '').trim() || tr('friend');
  const learningZh = (me?.learning_lang || 'zh') === 'zh';

  // Données de la grille packs : pack de démarrage en tête, puis la vitrine. On
  // complète à un nombre pair (spacer) pour que la dernière rangée reste alignée.
  const gridData = [{ id: 'starter', __starter: true }, ...(packs || [])];
  if (gridData.length % 2 === 1) gridData.push({ id: '__spacer', __spacer: true });

  async function submitProfile() {
    const n = name.trim();
    if (!n) {
      setProfileErr(tr('profile_name_required'));
      fxImpact();
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      nameShake.setValue(0);
      Animated.sequence([1, -1, 0.6, 0].map((toValue) => Animated.timing(nameShake, { toValue, duration: 60, useNativeDriver: true }))).start();
      return;
    }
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
      setSavingProfile(false); // en cas de succès, reste occupé jusqu'au changement de page
    }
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
  // (qui apparaît alors), puis on ouvre la page Collection sur ce mot.
  const capturedOnceRef = useRef(false);
  // Onglets « forcés visibles » en avance de phase (le tag apparaît dans le menu
  // AVANT que la page correspondante ne charge → transition lisible en 2 temps).
  const [revealedTabs, setRevealedTabs] = useState([]);
  const revealTab = (...keys) => setRevealedTabs((prev) => Array.from(new Set([...prev, ...keys])));
  const [flyCard, setFlyCard] = useState(null); // { chinese, pinyin } | null
  function refreshBalance() { getMe().then((m) => setBalance(m?.balance ?? null)).catch(() => {}); }

  // Avance en 2 temps : (1) le(s) onglet(s) de l'étape suivante apparaît/apparaissent
  // dans le menu ; (2) après une pause, la page charge. tabsFor = clés d'onglets dont
  // le revealKey == étape suivante.
  const stagingRef = useRef(false); // anti double-tap pendant la pause
  function stagedGoNext(delay = 820) {
    if (stagingRef.current) return;
    const nextKey = STEP_KEYS[stepIdx + 1];
    const keys = PREVIEW_TABS.filter((tb) => tb.revealKey === nextKey).map((tb) => tb.key);
    if (!keys.length) { goNext(); return; }
    fxTap();
    revealTab(...keys);
    stagingRef.current = true;
    after(delay, () => { stagingRef.current = false; goNext(); });
  }

  // Capture du 1er mot : la carte apparaît, se laisse lire, plonge dans l'onglet
  // Collection (qui rebondit), puis la page Collection s'ouvre sur ce mot.
  const tabRefs = useRef({});
  const [capturedWord, setCapturedWord] = useState(null);
  const [bumpedTab, setBumpedTab] = useState(null);
  const cardPop = useRef(new Animated.Value(0)).current;
  const cardX = useRef(new Animated.Value(0)).current;
  const cardY = useRef(new Animated.Value(0)).current;
  const [cardEnd, setCardEnd] = useState({ x: 0, y: 0 });
  async function handleCaptured(w) {
    refreshBalance();
    if (capturedOnceRef.current) return;
    capturedOnceRef.current = true;
    setCapturedWord(w);
    Keyboard.dismiss();
    fxSuccess();
    revealTab('collection');
    const end = await collectionTabCenter();
    setCardEnd(end);
    setFlyCard({ chinese: w?.chinese || '', pinyin: w?.pinyin || '' });
    cardPop.setValue(0); cardX.setValue(0); cardY.setValue(0);
    const dive = { duration: 720, useNativeDriver: true };
    Animated.sequence([
      // timing et non spring : un ressort ne se « termine » qu'une fois immobile (~1 s d'attente).
      Animated.timing(cardPop, { toValue: 1, duration: 260, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true }),
      Animated.delay(320),
      // Petit élan vers le haut (back) puis plongeon, pendant que x glisse : trajectoire courbe.
      Animated.parallel([
        Animated.timing(cardX, { toValue: 1, easing: Easing.inOut(Easing.quad), ...dive }),
        Animated.timing(cardY, { toValue: 1, easing: Easing.in(Easing.back(1.4)), ...dive }),
      ]),
    ]).start(({ finished }) => {
      if (!finished) return;
      setFlyCard(null);
      setBumpedTab('collection');
      fxImpact();
      after(600, () => goNext());
    });
  }

  // Étape packs : capturer le pack de démarrage (= seed des 10 mots) l'ouvre en grand
  // (PackOpening) : ses mots défilent, il plonge dans la Collection, puis la suite.
  const starterCardRef = useRef(null);
  const [opening, setOpening] = useState(null); // { words, from, to }
  const [packTaken, setPackTaken] = useState(false); // la carte a quitté la grille
  const collectionTabCenter = async () => (await centerIn(rootRef.current, tabRefs.current.collection))
    || { x: 6 + 1.5 * (screenW - 12) / 5, y: screenH - ((insets.bottom > 0 ? insets.bottom + 6 : 12) + 32) };
  function onPackOpened() {
    setOpening(null);
    setBumpedTab('collection');
    fxImpact();
    after(350, () => stagedGoNext()); // l'onglet Quiz apparaît, puis la page quiz charge
  }
  async function captureStarterPack() {
    if (capturingStarter) return;
    setCapturingStarter(true);
    let words = [];
    try {
      const d = await addStarterWords();
      setStarterIds(d?.ids || []);
      words = d?.words || [];
      setStarterWords(words);
      fxSuccess();
      refreshBalance();
    } catch { /* on avance : startFirstQuiz redemandera les mots */ }
    // Le bouton reste occupé jusqu'au changement de page (pas de 2e capture).
    if (!words.length) { stagedGoNext(); return; }
    const [center, box, to] = await Promise.all([
      centerIn(rootRef.current, starterCardRef.current), measureNode(starterCardRef.current), collectionTabCenter(),
    ]);
    setBumpedTab(null); // déjà rebondi à l'étape capture : on réarme
    setPackTaken(true);
    setOpening({ words, to, from: center && box ? { ...center, w: box.w } : { x: screenW / 2, y: screenH * 0.46, w: 160 } });
  }

  // Les packs de la vitrine ne s'ouvrent pas encore : un tap ramène l'œil sur le pack à prendre.
  const starterPulse = useRef(new Animated.Value(0)).current;
  function nudgeStarter() {
    if (capturingStarter) return;
    fxTap();
    starterPulse.setValue(0);
    Animated.sequence([
      Animated.timing(starterPulse, { toValue: 1, duration: 130, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(starterPulse, { toValue: 0, friction: 4, tension: 120, useNativeDriver: true }),
    ]).start();
  }

  async function startFirstQuiz() {
    if (seeding) return;
    setSeeding(true);
    try {
      let ids = starterIds;
      if (!ids || !ids.length) { const d = await addStarterWords(); ids = d?.ids || []; }
      if (ids.length) {
        const cfg = { type: learningZh ? 'pinyin' : 'word', count: ids.length, ids, title: 'Jiayou' };
        fxImpact();
        transition(() => { setSeeding(false); setQuizCfg(cfg); });
      } else goNext();
    } catch { goNext(); }
  }

  // Fin du quiz → directement la célébration (sans repasser par la page de réglages).
  function onQuizComplete(r) {
    refreshBalance();
    transition(() => {
      setQuizResult(r || null);
      setQuizCfg(null);
      setStepIdx(STEP_KEYS.indexOf('celebrate'));
      fxSuccess();
    });
  }

  const anim = { opacity: fade, transform: [{ translateY: slide }] };
  const barVisible = orank(cur) >= orank('search');
  const tabBarH = 60 + (insets.bottom > 0 ? insets.bottom + 6 : 12);

  // Progressive disclosure : l'utilisateur « récupère » ses pièces via le CTA de
  // l'étape welcome (« Capture them ») → le chip solde apparaît dès l'étape search.
  const coinsRevealed = coinsLanded || orank(cur) >= orank('search');

  return (
    <View ref={rootRef} collapsable={false} style={{ flex: 1, backgroundColor: '#fff' }}>
      {/* Header de l'app : le chip de plan est remplacé par le stepper ; les pièces
          ne se révèlent qu'après la 1re capture ; cloche masquée (onboarding). */}
      <Header
        profile={{ ...(me || {}), balance: countingBalance ?? balance }}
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
              onComplete={onQuizComplete}
              onExit={() => transition(() => setQuizCfg(null))}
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
        ) : cur === 'collection' ? (
          // La VRAIE carte de la collection, sur le mot capturé ; flèche gauche = suite.
          <CollectionScreen
            onboarding={{
              word: capturedWord || {},
              learningLang: me?.learning_lang,
              title: tr('sc_title'),
              body: tr(learningZh ? 'sc_body' : 'sc_body_latin'),
              nextLabel: tr('sc_next'),
              onNext: () => stagedGoNext(),
            }}
          />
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
                extraData={packTaken}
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
                      <Animated.View ref={starterCardRef} collapsable={false} style={{ opacity: packTaken ? 0 : 1, flex: 1, backgroundColor: '#fff', borderRadius: 16, overflow: 'hidden', marginBottom: 18, ...SHADOW_CARD_FLAT, transform: [{ scale: starterPulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] }) }] }}>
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
                      </Animated.View>
                    );
                  }
                  return <PackCard pack={item} onPress={nudgeStarter} fill flat />;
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
            <View style={{ alignItems: 'center' }}>
              <Image ref={formLogoRef} source={require('../../assets/logo-jiayou.png')} style={{ width: 72, height: 72, marginTop: 4, marginBottom: 6, opacity: introPlaying ? 0 : 1 }} resizeMode="contain" />
              <Animated.View style={{ width: '100%', alignItems: 'center', opacity: introAnim, transform: [{ translateY: introAnim.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }}>
              <View style={{ width: '100%', maxWidth: 420, marginTop: 10 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.muted, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.4 }}>{tr('profile_name_label')}</Text>
                <Animated.View style={{ transform: [{ translateX: nameShake.interpolate({ inputRange: [-1, 1], outputRange: [-9, 9] }) }] }}>
                  <TextInput
                    value={name}
                    onChangeText={(v) => { setName(v); if (profileErr) setProfileErr(''); }}
                    onFocus={() => setFocused('name')}
                    onBlur={() => setFocused(null)}
                    maxLength={50}
                    placeholder={tr('profile_name_ph')}
                    placeholderTextColor={COLORS.mutedLight}
                    returnKeyType="done"
                    style={{ borderWidth: 1.5, borderColor: profileErr ? COLORS.danger : focused === 'name' ? COLORS.jiayou : COLORS.line, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, fontSize: 17, color: '#1a1a2e' }}
                  />
                </Animated.View>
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
                  onFocus={() => setFocused('tagline')}
                  onBlur={() => setFocused(null)}
                  returnKeyType="done"
                  maxLength={100}
                  placeholder={t('ob_tagline_ph')}
                  placeholderTextColor={COLORS.mutedLight}
                  style={{ borderWidth: 1.5, borderColor: focused === 'tagline' ? COLORS.jiayou : COLORS.line, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, color: '#1a1a2e' }}
                />
              </View>
              <Button title={tr('profile_cta')} icon="arrow-forward" size="lg" loading={savingProfile} onPress={submitProfile} style={{ marginTop: 28, alignSelf: 'center' }} />
              </Animated.View>
            </View>
          )}

          {cur === 'welcome' && (
            <View style={{ alignItems: 'center' }}>
              <Text style={titleStyle}>{tr('s1_title', { name: displayName })}</Text>
              <Text style={bodyStyle}>{tr('s1_body')}</Text>

              {/* Encart solde facon hero Bank : carte en dégradé bleu, grosse pièce +
                  nombre blanc qui compte, badge « cadeau de bienvenue » → entraînant. */}
              <EntranceView style={{ width: '100%', maxWidth: 340, marginTop: 26 }}>
                <View style={{ borderRadius: 28, overflow: 'hidden', shadowColor: COLORS.jiayou, shadowOffset: { width: 0, height: 14 }, shadowOpacity: 0.3, shadowRadius: 26 }}>
                  <LinearGradient
                    colors={['#5b8bff', COLORS.jiayou, '#2f52d6']}
                    start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                    style={{ paddingTop: 22, paddingBottom: 24, paddingHorizontal: 24, alignItems: 'center' }}
                  >
                    <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '800', letterSpacing: 1.5, textTransform: 'uppercase' }}>{tr('s1_balance')}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 }}>
                      <View ref={cardCoinRef} collapsable={false} style={{ opacity: burst || coinsLanded ? 0 : 1 }}>
                        <Feet size={52} />
                      </View>
                      {balance != null
                        ? <CountUp to={balance} duration={1200} style={{ fontSize: 60, fontWeight: '900', color: '#fff', letterSpacing: -1 }} />
                        : <Text style={{ fontSize: 60, fontWeight: '900', color: '#fff' }}>…</Text>}
                    </View>
                  </LinearGradient>
                </View>
              </EntranceView>

              <Button title={tr('s1_cta')} size="lg" disabled={accepting} onPress={acceptCoins} style={{ marginTop: 28, alignSelf: 'center' }} />
            </View>
          )}

          {cur === 'quiz' && (
            <View style={{ alignItems: 'center' }}>
              <Text style={titleStyle}>{tr('s4_title')}</Text>
              <Text style={bodyStyle}>{tr(starterWords.length ? 's4_body_tap' : 's4_body')}</Text>

              {/* Le chat dort sur le bord de la carte (dans la lottie 500×500 il occupe
                  y=209→348 : à 200, ses pattes sont à 139 px du haut). */}
              <View pointerEvents="none" style={{ height: 58, width: 200, overflow: 'hidden', marginTop: 18, marginBottom: -4, zIndex: 1 }}>
                <View style={{ position: 'absolute', top: -81, left: 0 }}><NavBarLottie size={200} /></View>
              </View>

              {/* Ni ombre ni elevation : pendant le fondu d'entrée, Android en dessinait un
                  contour gris autour de la carte. */}
              <View style={{ width: '100%', maxWidth: 440, backgroundColor: '#f1f6ff', borderRadius: 28, paddingHorizontal: 16, paddingTop: 20, paddingBottom: 18 }}>
                {starterWords.length ? <StarterWords words={starterWords} lang={me?.learning_lang || 'zh'} /> : null}

                <View style={{ flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 16, marginTop: starterWords.length ? 18 : 0, marginBottom: 16 }}>
                  <View style={quizInfo}>
                    <Ionicons name={learningZh ? 'text' : 'create'} size={15} color={COLORS.jiayou} />
                    <Text style={quizInfoText}>{learningZh ? t('qz_pinyin') : t('qz_mode_write')}</Text>
                  </View>
                  <View style={quizInfo}>
                    <Ionicons name="albums" size={15} color={COLORS.jiayou} />
                    <Text style={quizInfoText}>{starterIds?.length || 10} {tr('words')}</Text>
                  </View>
                  <View style={quizInfo}>
                    <Feet size={16} />
                    <Text style={quizInfoText}>{tr('s4_win')}</Text>
                  </View>
                </View>

                <Button
                  title={seeding ? tr('s4_loading') : tr('s4_cta')}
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
                  <BouncyIcon name="trophy" size={48} color="#f5b301" delay={220} />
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

      {cur === 'profile' && introPlaying ? (
        <LogoIntro targetRef={formLogoRef} progress={introAnim} label={tr('profile_welcome')} onDone={() => setIntroPlaying(false)} />
      ) : null}

      {/* Étape coins : disclaimer légal en bas de l'écran. */}
      {cur === 'welcome' ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 24, right: 24, bottom: insets.bottom + 12, alignItems: 'center' }}>
          <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.mutedLight, textAlign: 'center', letterSpacing: 0.3 }}>{tr('s1_disclaimer')}</Text>
        </View>
      ) : null}

      {/* Gerbe de pièces de l'encart vers le solde du header (étape coins). */}
      {burst ? <CoinBurst from={burst.from} to={burst.to} onLand={onCoinLand} onDone={onCoinsDone} /> : null}

      {/* Carte capturée qui glisse vers l'onglet Collection (2e sur 5). */}
      {flyCard ? (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute', left: 0, top: 0, zIndex: 60,
              opacity: Animated.multiply(
                cardPop.interpolate({ inputRange: [0, 0.4], outputRange: [0, 1], extrapolate: 'clamp' }),
                cardX.interpolate({ inputRange: [0, 0.88, 1], outputRange: [1, 1, 0] }),
              ),
              transform: [
                { translateX: cardX.interpolate({ inputRange: [0, 1], outputRange: [screenW / 2 - 70, cardEnd.x - 70] }) },
                { translateY: cardY.interpolate({ inputRange: [0, 1], outputRange: [screenH * 0.40 - 55, cardEnd.y - 55] }) },
                { scale: Animated.multiply(
                  cardPop.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }),
                  cardX.interpolate({ inputRange: [0, 1], outputRange: [1, 0.24] }),
                ) },
                { rotate: cardX.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-10deg'] }) },
              ],
            }}
          >
            <View style={{ width: 140, backgroundColor: '#f4f7ff', borderRadius: 18, paddingVertical: 16, paddingHorizontal: 14, alignItems: 'center', borderWidth: 1.5, borderColor: COLORS.jiayou, shadowColor: '#0b1a40', shadowOffset: { width: 0, height: 14 }, shadowOpacity: 0.3, shadowRadius: 22, elevation: 14 }}>
              <Text style={{ fontSize: 36, fontWeight: '800', color: COLORS.jiayou }}>{flyCard.chinese}</Text>
              {flyCard.pinyin ? <Text style={{ fontSize: 13, color: '#6c757d', marginTop: 4 }}>{flyCard.pinyin}</Text> : null}
            </View>
          </Animated.View>
      ) : null}

      {/* Barre d'onglets qui se dévoile étape par étape (masquée pendant le quiz
          actif : le clavier la couvrirait et elle réduirait la place du quiz). */}
      {barVisible && !quizCfg ? <PreviewTabBar cur={cur} insets={insets} t={t} extraRevealed={revealedTabs} tabRefs={tabRefs} bumped={bumpedTab} /> : null}

      {opening ? <PackOpening {...opening} title={tr('s3_starter_title')} skipLabel={tr('s3_skip')} onDone={onPackOpened} /> : null}

      {/* Confettis de célébration sur la dernière étape (au-dessus du contenu). */}
      {cur === 'celebrate' ? <Confetti /> : null}

      {/* Sélecteur de pays (étape profile). */}
      <CountryPicker
        visible={picking}
        selected={country}
        query={countryQuery}
        setQuery={setCountryQuery}
        onPick={(code) => { fxTap(); setCountry(code); setPicking(false); setCountryQuery(''); }}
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
  { key: 'collection', tkey: 'nav_collection', lib: MaterialCommunityIcons, icon: 'notebook', revealKey: 'collection' },
  { key: 'add', char: '加', label: 'Jiayou', revealKey: 'search' },
  { key: 'quiz', tkey: 'nav_quiz', lib: MaterialCommunityIcons, icon: 'pencil-box', revealKey: 'quiz' },
  { key: 'duels', tkey: 'nav_duels', lib: Ionicons, icon: 'game-controller', revealKey: 'celebrate' },
];
const ACTIVE_BY_CUR = { search: 'add', collection: 'collection', packs: 'store', quiz: 'quiz', celebrate: 'duels' };

// fresh : onglet introduit par l'étape en cours → il « pop » même si la barre vient
// d'être montée. bump : rebond quand la carte capturée y atterrit.
function RevealTab({ revealed, fresh, bump, innerRef, children }) {
  const v = useRef(new Animated.Value(revealed && !fresh ? 1 : 0)).current;
  const b = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: revealed ? 1 : 0, friction: 5, tension: 90, useNativeDriver: true }).start();
  }, [revealed]);
  useEffect(() => {
    if (!bump) return;
    Animated.sequence([
      Animated.timing(b, { toValue: 1, duration: 110, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(b, { toValue: 0, friction: 3.5, tension: 130, useNativeDriver: true }),
    ]).start();
  }, [bump]);
  const scale = Animated.multiply(
    v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }),
    b.interpolate({ inputRange: [0, 1], outputRange: [1, 1.3] }),
  );
  return (
    <View ref={innerRef} collapsable={false} style={{ flex: 1 }}>
      <Animated.View style={{ height: 52, alignItems: 'center', justifyContent: 'center', gap: 3, opacity: v, transform: [{ scale }] }}>
        {children}
      </Animated.View>
    </View>
  );
}

function PreviewTabBar({ cur, insets, t, extraRevealed = [], tabRefs, bumped }) {
  // La barre monte depuis le bas à sa première apparition.
  const rise = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(rise, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, []);
  const activeKey = ACTIVE_BY_CUR[cur] || null;
  const bottomPad = insets.bottom > 0 ? insets.bottom + 6 : 12;
  return (
    <Animated.View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#ececf0', paddingTop: 8, paddingBottom: bottomPad, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [100, 0] }) }] }}>
      <View style={{ flexDirection: 'row', alignSelf: 'center', width: '100%', maxWidth: 560, paddingHorizontal: 6 }}>
        {PREVIEW_TABS.map((tab) => {
          const revealed = orank(cur) >= orank(tab.revealKey) || extraRevealed.includes(tab.key);
          const active = activeKey === tab.key;
          const color = active ? COLORS.jiayou : COLORS.muted;
          const Icon = tab.lib;
          return (
            <RevealTab
              key={tab.key}
              revealed={revealed}
              fresh={tab.revealKey === cur && !extraRevealed.includes(tab.key)}
              bump={bumped === tab.key}
              innerRef={(n) => { if (tabRefs) tabRefs.current[tab.key] = n; }}
            >
              {tab.char
                ? <Text style={{ fontSize: 23, fontWeight: '800', lineHeight: 25, color }}>{tab.char}</Text>
                : <Icon name={tab.icon} size={22} color={color} />}
              <Text style={{ fontSize: 10.5, fontWeight: active ? '700' : '500', color }}>{tab.label || t(tab.tkey)}</Text>
            </RevealTab>
          );
        })}
      </View>
    </Animated.View>
  );
}

// Stepper placé dans le header (fond bleu) à la place du chip de plan.
function HeaderStepper({ stepIdx, total }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {Array.from({ length: total }).map((_, i) => <StepDot key={i} active={i === stepIdx} done={i <= stepIdx} />)}
    </View>
  );
}

// Largeur animée (JS driver : la largeur n'est pas animable en natif).
function StepDot({ active, done }) {
  const w = useRef(new Animated.Value(active ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(w, { toValue: active ? 1 : 0, duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [active]);
  return (
    <Animated.View style={{ height: 6, borderRadius: 20, width: w.interpolate({ inputRange: [0, 1], outputRange: [6, 20] }), backgroundColor: done ? '#fff' : 'rgba(255,255,255,0.4)' }} />
  );
}

const titleStyle = { fontSize: 30, fontWeight: '900', color: '#1a1a2e', textAlign: 'center', marginBottom: 10, letterSpacing: -0.5 };
const bodyStyle = { fontSize: 16.5, color: '#4b5565', lineHeight: 23, textAlign: 'center', fontWeight: '500' };
const quizInfo = { flexDirection: 'row', alignItems: 'center', gap: 5 };
const quizInfoText = { fontSize: 13, fontWeight: '700', color: '#4b5565' };
