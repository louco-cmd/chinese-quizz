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
import NotifAsk from '../components/NotifAsk';
import { snooze } from '../notifAsk';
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
    profile_welcome: 'Welcome to Jiayou',
    profile_meaning: '加油 means “Keep going!”',
    profile_hello: 'First, let’s get to know each other.',
    profile_name_label: 'What’s your name?',
    profile_name_ph: 'Your name…',
    profile_country_label: 'Where are you from?',
    profile_why_label: 'Why are you learning?',
    profile_cta: 'Continue',
    profile_name_required: 'Please enter your name.',
    s1_title: 'A gift for you!',
    s1_body: 'In Jiayou, you use coins to collect words. Here are your first ones.',
    s1_balance: 'Your coins',
    s1_cta: 'Collect my coins',
    s1_disclaimer: 'Coins are never related to real money',
    s2_title: 'Capture your first word',
    s2_body: 'We typed “{q}” for you. Search it to find out what it means.',
    s2_body_free: 'Type a word you would like to learn, then search it.',
    s2_hint: 'Tap the magnifier',
    s2_found: 'Here it is! Capture it to keep it.',
    sc_title: 'Your first word is yours!',
    sc_body: 'Every word you capture is kept here, in your collection. Tap a character to discover its story.',
    sc_body_latin: 'Every word you capture is kept here, in your collection. Listen to it, or hide the translation to test yourself.',
    sc_next: 'Next step',
    s3_title: 'Want more words?',
    s3_body: 'In the JiaStore, the community shares ready-made packs of words. Open your first one, it’s free!',
    s3_starter_title: 'Your starter pack',
    s3_starter_sub: '10 essential words to begin',
    s3_starter_cta: 'Open it',
    s3_starter_free: 'Free',
    s3_skip: 'Tap to skip',
    s4_title: 'Now, make them stick!',
    s4_body: 'A short quiz helps you remember your words, and wins you coins.',
    s4_body_tap: 'A short quiz helps you remember them, and wins you coins. Tap a word to hear it first.',
    s4_win: 'Coins to win',
    s4_cta: 'Start my first quiz',
    s4_skip: 'Skip the quiz',
    s4_loading: 'Preparing your words…',
    s5_title: 'You’re ready!',
    s5_body: 'That’s all there is to it. A little every day, and your collection will grow.',
    s5_step_capture: 'Capture words',
    s5_step_quiz: 'Do quizzes',
    s5_step_coins: 'Win coins',
    s5_cta: 'Enter Jiayou',
    s5_score_label: 'correct answers',
    words: 'words',
  },
  fr: {
    profile_welcome: 'Bienvenue sur Jiayou',
    profile_meaning: '加油 veut dire « Allez, courage ! »',
    profile_hello: 'D’abord, faisons connaissance.',
    profile_name_label: 'Comment tu t’appelles ?',
    profile_name_ph: 'Ton nom…',
    profile_country_label: 'D’où viens-tu ?',
    profile_why_label: 'Pourquoi apprends-tu ?',
    profile_cta: 'Continuer',
    profile_name_required: 'Entre ton nom.',
    s1_title: 'Un cadeau pour toi !',
    s1_body: 'Sur Jiayou, les pièces servent à collectionner des mots. Voici tes premières.',
    s1_balance: 'Tes pièces',
    s1_cta: 'Récupérer mes pièces',
    s1_disclaimer: 'Les pièces ne sont jamais liées à de l’argent réel',
    s2_title: 'Capture ton premier mot',
    s2_body: 'On a écrit « {q} » pour toi. Cherche-le pour découvrir son sens.',
    s2_body_free: 'Écris un mot que tu aimerais apprendre, puis lance la recherche.',
    s2_hint: 'Touche la loupe',
    s2_found: 'Le voilà ! Capture-le pour le garder.',
    sc_title: 'Ton premier mot est à toi !',
    sc_body: 'Tes mots capturés sont rangés ici. Touche un caractère pour découvrir son histoire.',
    sc_body_latin: 'Chaque mot capturé est rangé ici, dans ta collection. Écoute-le, ou masque la traduction pour te tester.',
    sc_next: 'Étape suivante',
    s3_title: 'Envie de plus de mots ?',
    s3_body: 'Dans le JiaStore, la communauté partage des packs de mots tout prêts. Ouvre le premier, il est offert !',
    s3_starter_title: 'Ton pack de démarrage',
    s3_starter_sub: '10 mots essentiels pour commencer',
    s3_starter_cta: 'Ouvrir',
    s3_starter_free: 'Offert',
    s3_skip: 'Touche pour passer',
    s4_title: 'Maintenant, retiens-les !',
    s4_body: 'Un petit quiz t’aide à retenir tes mots, et te fait gagner des pièces.',
    s4_body_tap: 'Un petit quiz t’aide à les retenir, et te fait gagner des pièces. Touche un mot pour l’écouter avant.',
    s4_win: 'Pièces à gagner',
    s4_cta: 'Lancer mon premier quiz',
    s4_skip: 'Passer le quiz',
    s4_loading: 'Préparation de tes mots…',
    s5_title: 'C’est tout bon !',
    s5_body: 'Tu connais l’essentiel. Un peu chaque jour, et ta collection grandira.',
    s5_step_capture: 'Capture des mots',
    s5_step_quiz: 'Fais des quiz',
    s5_step_coins: 'Gagne des pièces',
    s5_cta: 'Entrer sur Jiayou',
    s5_score_label: 'bonnes réponses',
    words: 'mots',
  },
  zh: {
    profile_welcome: '欢迎来到加油',
    profile_meaning: '加油，一起坚持学下去！',
    profile_hello: '先来认识一下吧。',
    profile_name_label: '你叫什么名字？',
    profile_name_ph: '你的名字…',
    profile_country_label: '你来自哪里？',
    profile_why_label: '你为什么学习？',
    profile_cta: '继续',
    profile_name_required: '请输入你的名字。',
    s1_title: '送你一份礼物！',
    s1_body: '在 Jiayou，你用金币收集词语。这是你的第一笔金币。',
    s1_balance: '你的金币',
    s1_cta: '收下金币',
    s1_disclaimer: '金币与真实货币无关',
    s2_title: '收集你的第一个词',
    s2_body: '我们为你输入了“{q}”。搜索一下，看看它的意思。',
    s2_body_free: '输入一个你想学的词，然后搜索。',
    s2_hint: '点击放大镜',
    s2_found: '找到了！收集它，把它留下来。',
    sc_title: '第一个词是你的了！',
    sc_body: '你收集的每个词都保存在这里，你的词库里。点一个汉字，看看它的故事。',
    sc_body_latin: '你收集的每个词都保存在这里，你的词库里。听一听，或隐藏翻译来测试自己。',
    sc_next: '下一步',
    s3_title: '想要更多词吗？',
    s3_body: '在 JiaStore，社区会分享现成的词包。打开你的第一个词包，免费！',
    s3_starter_title: '你的入门词包',
    s3_starter_sub: '10 个入门必备词',
    s3_starter_cta: '打开',
    s3_starter_free: '免费',
    s3_skip: '点击跳过',
    s4_title: '现在，把它们记牢！',
    s4_body: '小测验帮你记住这些词，还能赢取金币。',
    s4_body_tap: '小测验帮你记住它们，还能赢取金币。先点一个词听听发音吧。',
    s4_win: '赢取金币',
    s4_cta: '开始我的第一个测验',
    s4_skip: '跳过测验',
    s4_loading: '正在准备你的词…',
    s5_title: '准备好了！',
    s5_body: '就是这么简单。每天学一点，你的词库会越来越大。',
    s5_step_capture: '收集词语',
    s5_step_quiz: '做测验',
    s5_step_coins: '赢取金币',
    s5_cta: '进入 Jiayou',
    s5_score_label: '答对',
    words: '词',
  },
};

// Mot pré-rempli à l'étape capture, selon la langue apprise (autre langue : champ vide).
const FIRST_WORD = { zh: 'nihao', en: 'hello', fr: 'bonjour' };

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

export default function TutorialScreen({ onDone, onClose, collectProfile = false, refCode = null, initialName = '', initialProfile = null, onOnboarded }) {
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

  // Profil déjà chargé par App : sans lui, un réseau coupé ferait enregistrer les langues par
  // défaut (zh/en) à la place de celles du compte.
  const [me, setMe] = useState(initialProfile);
  const [balance, setBalance] = useState(null);
  const [finishing, setFinishing] = useState(false);
  // Fin d'onboarding : on propose le rappel de demain. null = carte absente.
  const [notif, setNotif] = useState(null); // null | 'shown' | 'on'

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
  const [country, setCountry] = useState(initialProfile?.country || null);
  const [tagline, setTagline] = useState(initialProfile?.tagline || '');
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

  const firstWord = FIRST_WORD[me?.learning_lang || 'zh'] || '';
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
    if (notif === 'shown') snooze(); // entre sans répondre = « plus tard »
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

  // « Passer le quiz » (avant ou pendant) : les mots sont déjà dans la collection, on
  // va à la page de fin sans score ni pièces.
  function skipQuiz() {
    if (seeding) return;
    fxTap();
    transition(() => { setQuizCfg(null); setStepIdx(STEP_KEYS.indexOf('celebrate')); });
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
            <SkipLink label={tr('s4_skip')} onPress={skipQuiz} style={{ alignSelf: 'flex-end', marginRight: 8 }} />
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
              initialQuery={firstWord}
              subtitle={tr('s2_title')}
              helper={firstWord ? tr('s2_body', { q: firstWord }) : tr('s2_body_free')}
              foundLabel={tr('s2_found')}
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
          contentContainerStyle={{ flexGrow: 1, paddingTop: 24, paddingHorizontal: 26, paddingBottom: (barVisible ? 110 : (cur === 'welcome' ? 56 : 28) + insets.bottom) + (cur === 'profile' && kbHeight > 0 ? kbHeight + 24 : 0), justifyContent: cur === 'profile' ? 'flex-start' : 'center' }}
          keyboardShouldPersistTaps="handled"
        >
          {cur === 'profile' && (
            <View style={{ alignItems: 'center' }}>
              <Image ref={formLogoRef} source={require('../../assets/logo-jiayou.png')} style={{ width: 72, height: 72, marginTop: 4, marginBottom: 6, opacity: introPlaying ? 0 : 1 }} resizeMode="contain" />
              <Animated.View style={{ width: '100%', alignItems: 'center', opacity: introAnim, transform: [{ translateY: introAnim.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }}>
              {/* Une phrase d'accueil. */}
              <Text style={[bodyStyle, { fontSize: 18, fontWeight: '700', color: '#1a1a2e', marginTop: 4 }]}>
                {tr('profile_hello')}
              </Text>
              <View style={{ width: '100%', maxWidth: 420, marginTop: 20 }}>
                <Text style={fieldLabel}>{tr('profile_name_label')}</Text>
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
                <Text style={[fieldLabel, { marginTop: 18 }]}>{tr('profile_country_label')} <Text style={fieldOptional}>{t('ob_optional')}</Text></Text>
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
                <Text style={[fieldLabel, { marginTop: 18 }]}>{tr('profile_why_label')} <Text style={fieldOptional}>{t('ob_optional')}</Text></Text>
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
                <Text style={{ fontSize: 12.5, color: COLORS.mutedLight, marginTop: 7 }}>{t('ob_tagline_hint')}</Text>
              </View>
              <Button title={tr('profile_cta')} icon="arrow-forward" size="lg" loading={savingProfile} onPress={submitProfile} style={{ marginTop: 20, alignSelf: 'center' }} />
              </Animated.View>
            </View>
          )}

          {cur === 'welcome' && (
            <View style={{ alignItems: 'center' }}>
              <Text style={titleStyle}>{tr('s1_title')}</Text>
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

              <Button title={tr('s1_cta')} size="lg" disabled={accepting} onPress={acceptCoins} style={{ marginTop: 24, alignSelf: 'center' }} />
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
              <SkipLink label={tr('s4_skip')} disabled={seeding} onPress={skipQuiz} style={{ marginTop: 10 }} />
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

              {/* La boucle du jeu, résumée : ce que l'élève vient de faire. Laisse la place au
                  rappel de demain quand on le propose : une seule chose à lire. */}
              {notif ? null : <EntranceView delay={160} style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', marginTop: 20, width: '100%', maxWidth: 360 }}>
                {[['add-circle', 's5_step_capture'], ['school', 's5_step_quiz'], [null, 's5_step_coins']].map(([icon, k], i) => (
                  <View key={k} style={{ flex: 1, flexDirection: 'row' }}>
                    {i ? <Ionicons name="chevron-forward" size={16} color={COLORS.mutedLight} style={{ marginTop: 14, marginHorizontal: -8 }} /> : null}
                    <View style={{ flex: 1, alignItems: 'center' }}>
                      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#eaf1ff', alignItems: 'center', justifyContent: 'center' }}>
                        {icon ? <Ionicons name={icon} size={22} color={COLORS.jiayou} /> : <Feet size={24} />}
                      </View>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: '#1a1a2e', textAlign: 'center', marginTop: 6 }}>{tr(k)}</Text>
                    </View>
                  </View>
                ))}
              </EntranceView>}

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

              <NotifAsk where="welcome" always showLater={false} style={{ marginTop: 22 }}
                onShown={(v) => setNotif(v ? 'shown' : null)} onDone={(r) => setNotif(r === 'on' ? 'on' : null)} />

              <Button title={tr('s5_cta')} icon="rocket" size="lg" variant={notif === 'shown' ? 'secondary' : 'primary'} loading={finishing} onPress={finish} style={{ marginTop: notif ? 18 : 30, alignSelf: 'center' }} />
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
        <LogoIntro targetRef={formLogoRef} progress={introAnim} label={tr('profile_welcome')} sublabel={tr('profile_meaning')} onDone={() => setIntroPlaying(false)} />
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

// Lien discret : l'action principale reste le quiz.
function SkipLink({ label, onPress, disabled = false, style }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" hitSlop={6}
      style={[{ paddingVertical: 10, paddingHorizontal: 12, opacity: disabled ? 0.4 : 1 }, style]}>
      <Text style={{ fontSize: 14, fontWeight: '600', color: COLORS.muted }}>{label}</Text>
    </Pressable>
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
const fieldLabel = { fontSize: 16, fontWeight: '700', color: '#1a1a2e', marginBottom: 8 };
const fieldOptional = { fontSize: 13, fontWeight: '500', color: COLORS.mutedLight };
