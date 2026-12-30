import './global.css';
import { useEffect, useState, useCallback, useRef } from 'react';
import { View, Text, Pressable, ActivityIndicator, AppState, BackHandler, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { getToken, setToken, getHeaderProfile, profileIsStale, getUnseenEnvelopes, markEnvelopesSeen, completeTutorial, savePushToken, getPendingRef, setPendingRef, clearPendingRef, setUpgradeHandler, setCoinsHandler, setUnauthorizedHandler, getTrophies, markIgPromoSeen, getDailyQuiz, markPushOpened } from './src/api';
import { configurePurchases } from './src/purchases';
import { registerForPush, configureNotificationHandler, addNotificationResponseListener } from './src/push';
import { LangContext, makeT } from './src/i18n';
import { initSentry, wrapApp } from './src/sentry';

// Initialise Sentry le plus tôt possible (avant le premier rendu). No-op si le
// module natif ou le DSN est absent (voir src/sentry.js).
initSentry();
import useKeyboardOpen from './src/useKeyboardOpen';
import Header from './src/components/Header';
import VerifyEmailBanner from './src/components/VerifyEmailBanner';
import { VOICE_SEARCH } from './src/features';
import TabBar from './src/components/TabBar';
import LoginScreen from './src/screens/LoginScreen';
import TeachersScreen from './src/screens/TeachersScreen';
import MyTeacherScreen from './src/screens/MyTeacherScreen';
import MessagesScreen from './src/screens/MessagesScreen';
import CollectionScreen from './src/screens/CollectionScreen';
import AddWordScreen from './src/screens/AddWordScreen';
import QuizScreen from './src/screens/QuizScreen';
import DuelsScreen from './src/screens/DuelsScreen';
import AccountScreen from './src/screens/AccountScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import TrophiesScreen from './src/screens/TrophiesScreen';
import AdminStatsScreen from './src/screens/AdminStatsScreen';
import BankScreen from './src/screens/BankScreen';
import PricingScreen from './src/screens/PricingScreen';
import StoreScreen from './src/screens/StoreScreen';
import CreatePackScreen from './src/screens/CreatePackScreen';
import ImportWordsScreen from './src/screens/ImportWordsScreen';
import SupportScreen from './src/screens/SupportScreen';
import LegalScreen from './src/screens/LegalScreen';
import { TERMS_BLOCKS, PRIVACY_BLOCKS, CREDITS_BLOCKS } from './src/data/legalContent';
import OnboardingScreen from './src/screens/OnboardingScreen';
import TutorialScreen from './src/screens/TutorialScreen';
import TeacherHome from './src/screens/teacher/TeacherHome';
import WritingPracticeScreen from './src/screens/WritingPracticeScreen';
import TeacherTutorialScreen from './src/screens/teacher/TeacherTutorialScreen';
import ForgotPasswordScreen from './src/screens/ForgotPasswordScreen';
import ResetPasswordScreen from './src/screens/ResetPasswordScreen';
import WelcomePremiumScreen from './src/screens/WelcomePremiumScreen';
import { RedEnvelopeReceivedPopup } from './src/components/RedEnvelopePopups';
import PremiumLimitPopup from './src/components/PremiumLimitPopup';
import EarnCoinsPopup from './src/components/EarnCoinsPopup';
import UpdateAvailablePopup from './src/components/UpdateAvailablePopup';
import TrophyUnlockedSheet from './src/components/TrophyUnlockedSheet';
import InstagramPromoSheet from './src/components/InstagramPromoSheet';
import ReviewPromptSheet from './src/components/ReviewPromptSheet';
import { setReviewPromptHandler } from './src/reviewPrompt';
import { checkStoreUpdate } from './src/appUpdate';
import { readProfile, saveProfile, clearProfile } from './src/profileCache';
import { ErrorRetry } from './src/components/ErrorRetry';
import CatLoader from './src/components/CatLoader';
import BootScreen from './src/components/BootScreen';
import NotifAsk from './src/components/NotifAsk';
import BottomSheet from './src/ui/BottomSheet';
import { askState, snooze } from './src/notifAsk';
import Coachmarks from './src/components/Coachmarks';
import VideoCallScreen from './src/screens/VideoCallScreen';

// Recherche à la voix : en sommeil, chargée seulement si on l'ouvre (cf. features.js).
const Voice = VOICE_SEARCH ? require('./src/components/VoiceCat') : null;

function App() {
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [tab, setTab] = useState('add'); // page d'accueil = Add words
  const [bankReturn, setBankReturn] = useState('add');
  const [quizPack, setQuizPack] = useState(null); // pack à quizzer (depuis store/account)
  const [dailyQuizIds, setDailyQuizIds] = useState(null); // ids du quiz du jour (push quotidien)
  const [editPack, setEditPack] = useState(null); // pack à éditer (create-pack pré-rempli)
  const [duelDeepLink, setDuelDeepLink] = useState(null); // id de duel à ouvrir en détail (depuis une notif)
  const [msgConvId, setMsgConvId] = useState(null); // id de conversation à ouvrir (depuis une notif « message »)
  const [storeSort, setStoreSort] = useState(null); // tri imposé au JiaStore (notif « nouveau pack » → recent)
  const [videoCallLesson, setVideoCallLesson] = useState(null); // visio plein-écran : number (élève) | slot {id, student_id, student_name} (prof)
  const [endCourse, setEndCourse] = useState(null); // slot du cours terminé → page « fin de cours » (prof)
  const [teacherView, setTeacherView] = useState(null); // prof ouvert depuis Settings (« My teacher »)
  const [teachersMentorId, setTeachersMentorId] = useState(null); // prof à auto-ouvrir dans l'annuaire (retour achat Stripe)

  // Ouvre la page « mon prof » depuis les réglages (lien My teacher).
  const openTeacher = (teacher) => { setTeacherView(teacher); setBankReturn('settings'); setTab('myteacher'); };

  // Lance un quiz sur un pack possédé → onglet Quiz, popup de réglages pré-rempli.
  const startPackQuiz = (pack) => { setQuizPack(pack); setTab('quiz'); };
  // Édite un pack créé → page create-pack pré-remplie.
  const startEditPack = (detail) => { setEditPack(detail); setTab('create-pack'); };

  // Profil + aiguillage onboarding/tutoriel.
  const [profile, setProfile] = useState(null);
  const [slowStart, setSlowStart] = useState(false); // profil introuvable : écran « réessayer » au lieu du chat
  const [flow, setFlow] = useState(null); // null | 'onboarding' | 'tutorial'
  const [flowFromSettings, setFlowFromSettings] = useState(false);
  const [duelDefeat, setDuelDefeat] = useState(false); // duel perdu → header + fond rouge
  const [capturedCount, setCapturedCount] = useState(0); // mots capturés depuis l'accueil → rebond de l'onglet Collection
  const [showCoachmarks, setShowCoachmarks] = useState(false); // coachmarks post-onboarding (stats + duels)

  // Flux d'auth hors connexion + entrées par URL (web) : reset password, retour Stripe.
  const [authView, setAuthView] = useState('login'); // 'login' | 'forgot' | 'reset'
  const [resetToken, setResetToken] = useState(null);
  const [showWelcome, setShowWelcome] = useState(false);
  const [envelopes, setEnvelopes] = useState([]); // red envelopes non vues
  const [paywall, setPaywall] = useState(null); // feature de la limite atteinte → popup Go Premium
  const [needCoins, setNeedCoins] = useState(false); // solde insuffisant → popup « gagner des pièces »
  const [trophyQueue, setTrophyQueue] = useState([]); // trophées fraîchement débloqués → drawer
  const [showIg, setShowIg] = useState(false); // drawer « suivez-nous sur Instagram » (1×/user)
  const [showReview, setShowReview] = useState(false); // sheet « note l'app »
  const igHandledRef = useRef(false);
  const [notifSheet, setNotifSheet] = useState(false); // rappel « active les notifications » à l'ouverture
  const [updateUrl, setUpdateUrl] = useState(null); // build store plus récent → popup incitative
  const [lang, setLang] = useState('en'); // langue de l'interface (en | zh | fr)
  const [refCode, setRefCode] = useState(null); // code de parrainage capté (?ref=)
  // Web mobile : le clavier réduit la zone visible et la TabBar recouvrirait le
  // bas du contenu (champ de réponse du quiz…) → on la masque le temps de la saisie.
  const kbOpen = useKeyboardOpen();
  const [spoken, setSpoken] = useState(null);          // mot dit au chat → cherché par l'accueil
  const [voiceBlocked, setVoiceBlocked] = useState(false); // résultats déjà à l'écran

  // Paywall global : toute réponse API portant `upgradeRequired` (limites du plan
  // gratuit : mots, duels, quiz, packs…) ouvre la popup « Go Premium », au-dessus
  // de toutes les autres popups. Enregistré une fois au montage.
  useEffect(() => {
    setUpgradeHandler((feature) => setPaywall(feature || 'default'));
    setCoinsHandler(() => setNeedCoins(true));
    // Token expiré/invalide sur un appel authentifié → déconnexion propre (retour
    // au login) au lieu d'une session fantôme. `logout` est hoisté (function decl).
    setUnauthorizedHandler(() => { logout(); });
    return () => { setUpgradeHandler(null); setCoinsHandler(null); setUnauthorizedHandler(null); };
  }, []);

  // Une fois par lancement : si un build store plus récent existe, on propose la
  // mise à jour (non bloquant). Tout échec est silencieux (checkStoreUpdate → null).
  useEffect(() => {
    checkStoreUpdate().then((url) => { if (url) setUpdateUrl(url); });
  }, []);

  // Rappel à l'ouverture pour ceux qui n'ont pas activé les notifications : jamais le premier
  // jour, une fois par lancement au plus, et au rythme de notifAsk.js.
  const notifChecked = useRef(false);
  useEffect(() => {
    if (!authed || !profile?.has_seen_tutorial || flow || notifChecked.current) return undefined;
    const id = setTimeout(async () => {
      notifChecked.current = true;
      if (await askState({ minAge: 1 })) setNotifSheet(true);
    }, 2500);
    return () => clearTimeout(id);
  }, [authed, profile?.has_seen_tutorial, flow]);

  // Charge le profil et calcule l'aiguillage initial (sauf si `route:false`,
  // p.ex. quand on rejoue un flow depuis les réglages).
  // Au démarrage (`route`), un échec réseau est réessayé tout seul jusqu'à réussir : sans
  // profil frais, un nouvel inscrit sautait l'onboarding et le solde restait à « … ».
  const boot = useRef({ session: 0, fresh: false, tries: 0, timer: null }).current;
  const loadProfile = useCallback(async ({ route = true } = {}) => {
    const session = boot.session;
    clearTimeout(boot.timer);
    try {
      const me = await getHeaderProfile();
      if (!me?.id) throw new Error('bad profile'); // Wi-Fi public : une page de connexion répond à la place du serveur
      if (session !== boot.session) return null; // déconnecté ou changé de compte entre-temps
      boot.fresh = true; boot.tries = 0;
      setSlowStart(false);
      setProfile(me);
      try { configurePurchases(me.id); } catch { /* achats indisponibles : ne bloque pas l'app */ } // lie RevenueCat au compte
      // Enregistre le token si les notifications sont déjà autorisées. Ne demande rien ici :
      // la question se pose après le 1er quiz, puis à intervalles (src/notifAsk.js).
      registerForPush().then((tok) => { if (tok) savePushToken(tok).catch(() => {}); }).catch(() => {});
      if (route) {
        // Élève : onboarding + tutoriel FUSIONNÉS → le tutoriel collecte le nom
        // (completeOnboarding) à sa 1re étape. Le prof garde l'onboarding dédié.
        if (!me.onboarding_done) setFlow(me.role === 'teacher' ? 'onboarding' : 'tutorial');
        else if (!me.has_seen_tutorial) setFlow(me.role === 'teacher' ? 'teacher-tutorial' : 'tutorial');
        // Sinon on ne touche à rien : l'app a pu s'ouvrir sur le profil gardé en mémoire.
        // Red envelopes reçues à révéler (utilisateur déjà onboardé).
        if (me.onboarding_done) {
          getUnseenEnvelopes()
            .then((d) => { if (d.envelopes?.length) setEnvelopes(d.envelopes); })
            .catch(() => {});
        }
      }
      return me;
    } catch (e) {
      if (session !== boot.session) return null;
      if (e?.status === 404 && e.data?.error === 'Not found') { logout(); return null; } // compte supprimé
      if (route && !boot.fresh && e?.status !== 401) {
        setSlowStart(true);
        clearTimeout(boot.timer);
        boot.timer = setTimeout(() => loadProfile(), [2000, 4000, 8000, 15000][Math.min(boot.tries++, 3)]);
      }
      return null;
    }
  }, []);
  useEffect(() => () => clearTimeout(boot.timer), []);

  // Garde le dernier profil pour la prochaine ouverture.
  useEffect(() => {
    if (!profile || !boot.fresh) return;
    const session = boot.session;
    getToken().then((t) => { if (t && session === boot.session) saveProfile(t, profile); });
  }, [profile]);

  // Pas de profil après 8 s : on le dit, avec un bouton, pendant que ça continue d'essayer.
  useEffect(() => {
    if (!authed || profile || slowStart) return undefined;
    const id = setTimeout(() => setSlowStart(true), 8000);
    return () => clearTimeout(id);
  }, [authed, profile, slowStart]);

  // Rafraîchit UNIQUEMENT le solde/plan (léger), sans la logique de routage de
  // loadProfile. Le solde change depuis beaucoup d'endroits (quiz, duel, capture,
  // achat pack, enveloppe) → sinon le header reste souvent en retard.
  const refreshBalance = useCallback(() => {
    const session = boot.session;
    getHeaderProfile()
      .then((me) => setProfile((p) => (p && me?.id && session === boot.session ? { ...p, balance: me.balance, plan: me.plan, isPremium: me.isPremium } : p)))
      .catch(() => {});
  }, []);

  // Révèle les red envelopes non vues (drawer). Appelé au boot, au RETOUR AU PREMIER
  // PLAN et au TAP sur la notif → la popup apparaît quasi instantanément au lieu
  // d'attendre le prochain démarrage complet de l'app.
  const checkEnvelopes = useCallback(() => {
    getUnseenEnvelopes()
      .then((d) => { if (d.envelopes?.length) setEnvelopes(d.envelopes); })
      .catch(() => {});
  }, []);

  // Trophées : /api/m/trophies débloque à la lecture et renvoie `newlyUnlocked`.
  // On enrichit chaque nouveau trophée de son unité (pour le libellé) et on ouvre
  // le drawer d'obtention. Appelé après une activité (fin de quiz/duel) et au boot.
  const checkTrophies = useCallback(async () => {
    try {
      const d = await getTrophies();
      const fresh = d?.newlyUnlocked || [];
      if (!fresh.length) return;
      const unitByCat = Object.fromEntries((d.categories || []).map((c) => [c.key, c.unit]));
      setTrophyQueue(fresh.map((x) => ({ ...x, unit: x.unit || unitByCat[x.cat] })));
      if (d.balance != null) setProfile((p) => (p ? { ...p, balance: d.balance } : p));
    } catch { /* silencieux */ }
  }, []);

  // Au changement d'onglet si le solde a pu bouger, et au retour au premier plan.
  useEffect(() => { if (authed && profileIsStale()) refreshBalance(); }, [tab, authed, refreshBalance]);
  // Au boot (une fois connecté) : ramasse les trophées débloqués hors-session.
  useEffect(() => { if (authed) checkTrophies(); }, [authed, checkTrophies]);

  // Drawer Instagram : éligible côté serveur (showIgPromo = compte ≥ 3 j, jamais vu).
  // On l'affiche une fois, hors onboarding et sans empiler d'autres overlays.
  const dismissIg = useCallback(() => {
    setShowIg(false);
    markIgPromoSeen().catch(() => {});
    setProfile((p) => (p ? { ...p, showIgPromo: false } : p));
  }, []);
  useEffect(() => {
    if (igHandledRef.current || !authed || flow) return;
    if (!profile?.showIgPromo || !profile?.onboarding_done) return;
    if (trophyQueue.length || envelopes.length || showWelcome) return;
    igHandledRef.current = true;
    setShowIg(true);
  }, [authed, flow, profile, trophyQueue, envelopes, showWelcome]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active' && authed) { if (boot.fresh) refreshBalance(); else loadProfile(); checkEnvelopes(); } });
    return () => sub.remove();
  }, [authed, refreshBalance, checkEnvelopes, loadProfile]);

  // Demande d'avis (Android) : reviewPrompt.js décide du moment, App affiche le sheet.
  useEffect(() => {
    setReviewPromptHandler(() => setShowReview(true));
    return () => setReviewPromptHandler(null);
  }, []);

  // Détecte les entrées par URL sur web (lien email de reset, retour de paiement Stripe).
  useEffect(() => {
    if (typeof window === 'undefined' || !window.location) return;
    try {
      const url = new URL(window.location.href);
      const token = url.searchParams.get('token') || url.searchParams.get('reset_token');
      if (url.pathname.includes('reset-password') && token) {
        setResetToken(token); setAuthView('reset');
      } else if (url.pathname.includes('welcome-jiayou-premium') || url.searchParams.get('session_id')) {
        setShowWelcome(true);
      } else if (url.searchParams.get('lesson_pack') === 'success') {
        // Retour d'achat de crédits de cours → rouvre la page du prof (annuaire).
        const t = parseInt(url.searchParams.get('teacher'), 10);
        if (t) { setTeachersMentorId(t); setTab('teachers'); }
        if (window.history?.replaceState) window.history.replaceState({}, '', '/');
      }
      // Parrainage : ?ref=CODE → on persiste (survit au redirect Google OAuth) et
      // on retire le paramètre de l'URL pour ne pas le rejouer.
      const ref = url.searchParams.get('ref');
      if (ref) {
        setPendingRef(ref);
        setRefCode(ref);
        if (window.history?.replaceState) {
          url.searchParams.delete('ref');
          window.history.replaceState({}, '', url.pathname + url.search + url.hash);
        }
      }
    } catch { /* ignore URL invalide */ }
  }, []);

  // Hydrate le code de parrainage persisté (si l'utilisateur revient après le
  // redirect Google, la query a disparu mais le storage le conserve).
  useEffect(() => { getPendingRef().then((r) => { if (r) setRefCode(r); }); }, []);

  function clearUrl() {
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState({}, '', '/');
    }
  }

  useEffect(() => { configureNotificationHandler(); }, []);

  // Routage des notifications tapées → écran ciblé (au lieu d'ouvrir toujours la
  // home). Le backend envoie `data.type` (+ ids) : cf. notify() côté serveur.
  useEffect(() => {
    const cleanup = addNotificationResponseListener((data) => {
      const type = data?.type;
      if (data?.pushId) markPushOpened(data.pushId).catch(() => {});
      if ((type === 'duel_result' || type === 'duel_reminder' || type === 'duel_expired') && data.duelId) {
        setDuelDeepLink(Number(data.duelId)); // ouvre le détail du duel (résultat ou à jouer)
        setTab('duels');
      } else if (type === 'duel_new' || type === 'duel_expired') {
        setTab('duels');
      } else if (type === 'pack_new') {
        setStoreSort('recent'); // atterrit sur le JiaStore, tri « nouveautés »
        setTab('store');
      } else if (type === 'pack_sold') {
        setTab('store');
      } else if (type === 'red_envelope' || type === 'reengage') {
        setTab('add'); // enveloppes en popup / relance inactif → home
        if (type === 'red_envelope') checkEnvelopes(); // révèle tout de suite au tap
      } else if (type === 'message') {
        if (data.conversationId) setMsgConvId(Number(data.conversationId)); // ouvre le fil ciblé
        setTab('messages'); // ouvre la messagerie (côté élève ; le prof arrive sur sa home)
      } else if (type === 'daily_quiz') {
        // Push « quiz du jour » : récupère les 10 mots tailored puis ouvre le quiz.
        getDailyQuiz()
          .then((r) => { if (r?.ids?.length) setDailyQuizIds(r.ids); setTab('quiz'); })
          .catch(() => setTab('quiz'));
      }
    });
    return cleanup;
  }, [checkEnvelopes]);

  useEffect(() => {
    (async () => {
      const t = await getToken(); // ne rejette jamais, et répond en 8 s au pire
      // Compte déjà passé par l'onboarding : on ouvre tout de suite sur le dernier profil connu.
      const last = t ? await readProfile(t) : null;
      if (last?.onboarding_done && last.has_seen_tutorial) setProfile((p) => p || last);
      setAuthed(!!t);
      setReady(true);
      if (t) loadProfile();
    })();
  }, [loadProfile]);

  // Langue de l'interface = interface_lang du profil. Dépendance sur la VALEUR
  // interface_lang (pas l'objet profil) : sinon refreshBalance — qui recrée le
  // profil à chaque changement d'onglet en gardant l'ancienne langue — annulait
  // le choix fait en direct dans les réglages (retour à l'ancienne langue).
  useEffect(() => {
    if (['en', 'zh', 'fr'].includes(profile?.interface_lang)) setLang(profile.interface_lang);
  }, [profile?.interface_lang]);

  // Nouvelle session : les réponses et réessais de la précédente sont ignorés.
  function resetSession() {
    clearTimeout(boot.timer);
    boot.session += 1; boot.fresh = false; boot.tries = 0;
    setSlowStart(false);
    setProfile(null);
    setFlow(null);
    setFlowFromSettings(false);
  }

  async function onLoggedIn() {
    resetSession();
    setAuthed(true);
    setTab('add');
    await loadProfile();
  }

  async function logout() {
    resetSession();
    setAuthed(false);
    await setToken(null);
    clearProfile();
    setTab('add');
  }

  const backToSettings = () => { setFlowFromSettings(false); setFlow(null); setTab('settings'); };

  // Fin de l'onboarding : enchaîne vers le tutoriel pour un nouveau compte,
  // ou revient aux réglages si rejoué depuis là.
  async function onOnboardingDone(role) {
    if (flowFromSettings) { backToSettings(); return; }
    // Le code de parrainage a été transmis au backend par l'onboarding : on purge.
    clearPendingRef(); setRefCode(null);
    const me = await loadProfile({ route: false });
    // Compte fraîchement créé → on lance le tutoriel SAUF si on sait POSITIVEMENT
    // qu'il a déjà été vu. Si le refetch a échoué (réseau instable), `me` est null
    // → on le montre quand même plutôt que de le sauter par erreur. Les profs ont
    // leur propre tutoriel (auparavant sauté à tort ici).
    if (me?.has_seen_tutorial === true) { setFlow(null); return; }
    setFlow(role === 'teacher' ? 'teacher-tutorial' : 'tutorial');
  }

  async function onTutorialDone() {
    await loadProfile({ route: false });
    // Fin du tuto (onboarding OU relecture depuis les réglages) → accueil Jiayou +
    // coachmarks directionnels (stats compte / amis duels). On termine toujours sur
    // la home (et pas sur les réglages) pour que l'expérience de fin soit complète
    // et que les deux bulles s'affichent aussi quand on rejoue le tuto.
    setFlowFromSettings(false);
    setFlow(null);
    setTab('add');
    setShowCoachmarks(true);
  }

  // Le tuto prof n'appelle pas completeTutorial lui-même : on marque "vu" ici pour
  // qu'il ne se relance pas à chaque ouverture (sauf rejoué depuis les réglages).
  async function onTeacherTutorialDone() {
    if (!flowFromSettings) { try { await completeTutorial(); } catch { /* non bloquant */ } }
    await loadProfile({ route: false });
    if (flowFromSettings) backToSettings();
    else setFlow(null);
  }

  function handleSettingsOpen(name) {
    if (name === 'tutorial' || name === 'onboarding' || name === 'teacher-tutorial') {
      setFlowFromSettings(true);
      setFlow(name);
      return;
    }
    setBankReturn('settings');
    setTab(name);
  }

  // ── Retour matériel Android (bouton / geste depuis le bord) ──
  // Sur web le navigateur gère l'historique ; sur natif rien n'interceptait le
  // retour → l'app se fermait. On mappe ici chaque écran vers son parent, comme
  // les boutons « Back ». Les écrans à état interne (quiz/duel en cours, liste de
  // la collection…) enregistrent leur PROPRE handler : RN les appelle en premier
  // (ordre LIFO) et n'arrive ici que s'ils n'ont pas consommé le retour.
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const onBack = () => {
      // 1) Overlays d'abord.
      if (showCoachmarks) { setShowCoachmarks(false); return true; }
      if (showIg) { dismissIg(); return true; }
      if (trophyQueue.length > 0) { setTrophyQueue([]); return true; }
      if (envelopes.length > 0) { markEnvelopesSeen().catch(() => {}); setEnvelopes([]); return true; }
      if (showWelcome) return true; // page de bienvenue paiement : on reste
      // 2) Onboarding / tutoriel : on ne quitte jamais l'app par erreur.
      if (flow) { if (flowFromSettings) backToSettings(); return true; }
      // 3) Écran de login : laisser le comportement par défaut (quitter).
      if (!authed) return false;
      // 4) Plateforme prof : ses onglets gèrent leur propre retour.
      if (profile?.role === 'teacher') return false;
      // 5) Sous-écrans → parent (miroir de leurs boutons onBack).
      const PARENTS = { settings: 'account', account: 'add', writing: 'settings', 'create-pack': 'store', myteacher: 'settings', messages: 'settings' };
      if (PARENTS[tab]) { setTab(PARENTS[tab]); return true; }
      if (['bank', 'pricing', 'teachers', 'import', 'support', 'legal', 'terms', 'privacy', 'credits', 'trophies'].includes(tab)) {
        setTab(bankReturn || 'add'); return true;
      }
      // 6) Onglet principal (store/collection/quiz/duels) → accueil (Add Word).
      if (tab !== 'add') { setTab('add'); return true; }
      // 7) Accueil : comportement par défaut (quitter l'app).
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBack);
    return () => sub.remove();
  }, [tab, flow, flowFromSettings, authed, profile, showWelcome, envelopes, bankReturn, trophyQueue, showIg, showCoachmarks]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tap sur une notif du centre 🔔 → route vers l'écran ciblé (réutilise le même
  // routage que les push). Pour « message » : ouvre le fil ciblé si fourni.
  function handleNotifNavigate(n) {
    const type = n?.type;
    const data = n?.data || {};
    if (type === 'message') {
      if (data.conversationId) setMsgConvId(Number(data.conversationId));
      setTab('messages');
    } else if ((type === 'duel_result' || type === 'duel_reminder' || type === 'duel_expired') && data.duelId) {
      setDuelDeepLink(Number(data.duelId)); setTab('duels');
    } else if (type === 'duel_new' || type === 'duel_expired') {
      setTab('duels');
    } else if (type === 'pack_new' || type === 'pack_sold') {
      if (type === 'pack_new') setStoreSort('recent');
      setTab('store');
    } else if (type === 'red_envelope') {
      setTab('add'); checkEnvelopes();
    }
  }

  function renderScreen() {
    switch (tab) {
      case 'teachers': return <TeachersScreen onBack={() => setTab(bankReturn)} initialMentorId={teachersMentorId} onOpenedInitial={() => setTeachersMentorId(null)} />;
      case 'myteacher': return <MyTeacherScreen teacherId={teacherView?.teacher_id || teacherView?.id} teacherName={teacherView?.name} onBack={() => setTab('settings')} onVideoCall={setVideoCallLesson} />;
      case 'messages': return <MessagesScreen onBack={() => setTab('settings')} initialConvId={msgConvId} onInitialConsumed={() => setMsgConvId(null)} underTabBar />;
      case 'collection': return <CollectionScreen onNavigate={setTab} onOpenCredits={() => { setBankReturn('collection'); setTab('credits'); }} />;
      case 'add': return <AddWordScreen spoken={spoken} onSpoken={() => setSpoken(null)} onVoiceBlocked={setVoiceBlocked} onBalanceChanged={refreshBalance} onCaptured={() => setCapturedCount((n) => n + 1)} />;
      case 'quiz': return <QuizScreen onOpenStore={() => { setBankReturn('quiz'); setTab('store'); }} onCapture={() => setTab('add')} initialPack={quizPack} onInitialConsumed={() => setQuizPack(null)} initialQuizIds={dailyQuizIds} onInitialQuizConsumed={() => setDailyQuizIds(null)} onBalanceChanged={refreshBalance} onNavigate={setTab} onActivityDone={checkTrophies} />;
      case 'duels': return <DuelsScreen onDefeat={setDuelDefeat} emailVerified={profile?.emailVerified} onCapture={() => setTab('add')} onOpenStore={() => { setBankReturn('duels'); setTab('store'); }} initialDetailDuelId={duelDeepLink} onDeepLinkConsumed={() => setDuelDeepLink(null)} onActivityDone={checkTrophies} />;
      case 'account': return <AccountScreen onLogout={logout} onNavigate={setTab} onStartQuiz={startPackQuiz} onOpenTrophies={() => { setBankReturn('account'); setTab('trophies'); }} onVideoCall={setVideoCallLesson} />;
      case 'settings': return <SettingsScreen onLogout={logout} onOpen={handleSettingsOpen} onOpenTeacher={openTeacher} onBack={() => setTab('account')} isPremium={!!profile?.isPremium} />;
      case 'trophies': return <TrophiesScreen onBack={() => setTab(bankReturn || 'settings')} />;
      case 'admin-stats': return <AdminStatsScreen onBack={() => setTab('settings')} />;
      case 'bank': return <BankScreen onBack={() => setTab(bankReturn)} />;
      case 'pricing': return <PricingScreen onBack={() => setTab(bankReturn)} isPremium={!!profile?.isPremium} onPurchased={() => loadProfile({ route: false })} />;
      case 'store': return <StoreScreen onCreate={() => { setEditPack(null); setTab('create-pack'); }} canCreate onStartQuiz={startPackQuiz} onEditPack={startEditPack} onUpgrade={() => { setBankReturn('store'); setTab('pricing'); }} initialSort={storeSort} onSortConsumed={() => setStoreSort(null)} />;
      case 'create-pack': return <CreatePackScreen editPack={editPack} learningLang={profile?.learning_lang || 'zh'} nativeLang={profile?.native_lang || 'en'} onBack={() => { setEditPack(null); setTab('store'); }} onCreated={() => { setEditPack(null); setTab('store'); }} />;
      case 'import': return <ImportWordsScreen onBack={() => setTab(bankReturn)} onDone={() => setTab('add')} />;
      case 'writing': return <WritingPracticeScreen onBack={() => setTab('settings')} />;
      case 'support': return <SupportScreen onBack={() => setTab(bankReturn)} />;
      case 'legal': return <LegalScreen onBack={() => setTab(bankReturn)} />;
      case 'terms': return <LegalScreen onBack={() => setTab(bankReturn)} title={makeT(lang)('set_terms')} blocks={TERMS_BLOCKS} />;
      case 'privacy': return <LegalScreen onBack={() => setTab(bankReturn)} title={makeT(lang)('set_privacy_policy')} blocks={PRIVACY_BLOCKS} />;
      case 'credits': return <LegalScreen onBack={() => setTab(bankReturn)} title={makeT(lang)('set_credits')} blocks={CREDITS_BLOCKS} />;
      default: return <CollectionScreen />;
    }
  }

  const spinner = (
    // Bleu comme l'accueil et la connexion : on passe du chargement à la page sans flash.
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0d6efd' }}>
      <CatLoader size={200} />
    </View>
  );
  // Même ordre que renderBody : vrai tant que celui-ci n'aurait que le loader à montrer.
  const booting = !ready || (authed && !profile && !slowStart && authView !== 'reset' && !showWelcome && !flow);

  function renderBody() {
    if (!ready) return spinner;

    // Reset password (lien email) : accessible connecté ou non.
    if (authView === 'reset') {
      return <ResetPasswordScreen token={resetToken} onDone={() => { clearUrl(); setResetToken(null); setAuthView('login'); }} />;
    }

    if (!authed) {
      if (authView === 'forgot') return <ForgotPasswordScreen onBack={() => setAuthView('login')} />;
      return <LoginScreen onLoggedIn={onLoggedIn} onForgot={() => setAuthView('forgot')} />;
    }

    // Retour de paiement Stripe.
    if (showWelcome) {
      return <WelcomePremiumScreen onDone={() => { clearUrl(); setShowWelcome(false); loadProfile({ route: false }); }} />;
    }

    if (flow === 'onboarding') {
      return (
        <OnboardingScreen
          initial={{ name: profile?.name }}
          refCode={refCode}
          onDone={onOnboardingDone}
          onClose={flowFromSettings ? backToSettings : undefined}
        />
      );
    }
    if (flow === 'tutorial') {
      // Onboarding + tutoriel fusionnés : toujours depuis le début (logo, puis les champs,
      // pré-remplis si le compte les a déjà). Sinon quelqu'un qui quitte après avoir donné
      // son nom, ou has_seen_tutorial = false seul, démarrait directement aux pièces.
      return (
        <TutorialScreen
          onDone={onTutorialDone}
          onClose={flowFromSettings ? backToSettings : undefined}
          collectProfile
          initialProfile={profile}
          refCode={refCode}
          initialName={profile?.name || ''}
          onOnboarded={() => { clearPendingRef(); setRefCode(null); }}
        />
      );
    }
    if (flow === 'teacher-tutorial') {
      return (
        <TeacherTutorialScreen
          onDone={onTeacherTutorialDone}
          onClose={flowFromSettings ? backToSettings : undefined}
        />
      );
    }
    if (!profile) {
      if (!slowStart) return spinner;
      const t = makeT(lang);
      return (
        <View style={{ flex: 1, backgroundColor: '#fff' }}>
          <ErrorRetry onRetry={() => { setSlowStart(false); boot.tries = 0; loadProfile(); }}>
            <Pressable onPress={logout} hitSlop={10} accessibilityRole="button" style={{ marginTop: 22 }}>
              <Text style={{ fontSize: 14, fontWeight: '600', color: '#6c757d' }}>{t('set_logout')}</Text>
            </Pressable>
          </ErrorRetry>
        </View>
      );
    }

    // Professeur : plateforme dédiée (onglets Classes/Students/Profile).
    if (profile?.role === 'teacher') {
      return (
        <View style={{ flex: 1 }}>
          <TeacherHome profile={profile} onLogout={logout} onReplayFlow={handleSettingsOpen} onVideoCall={setVideoCallLesson}
            endCourse={endCourse} onCloseEndCourse={() => setEndCourse(null)} />
          {videoCallLesson != null && (
            <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
              <VideoCallScreen
                lessonId={typeof videoCallLesson === 'object' ? videoCallLesson.id : videoCallLesson}
                onBack={() => {
                  // Fin d'appel prof → enchaîne sur la page « fin de cours » pour l'élève du créneau.
                  const slot = typeof videoCallLesson === 'object' ? videoCallLesson : null;
                  setVideoCallLesson(null);
                  if (slot?.student_id) setEndCourse(slot);
                }}
              />
            </View>
          )}
        </View>
      );
    }

    return (
      <View className="flex-1" style={{ backgroundColor: duelDefeat ? '#fbeceb' : '#f8f9fa' }}>
        <Header
          profile={profile}
          bg={duelDefeat ? '#c0392b' : undefined}
          onAccount={() => setTab(tab === 'account' ? 'settings' : 'account')}
          accountIcon={tab === 'account' ? 'settings-outline' : 'person-circle'}
          onLogo={() => setTab('add')}
          onBalance={() => { if (tab !== 'bank') { setBankReturn(tab); setTab('bank'); } }}
          onPlan={() => { if (tab !== 'pricing') { setBankReturn(tab); setTab('pricing'); } }}
          onNotifNavigate={handleNotifNavigate}
          hideLogo={tab === 'add'}
        />
        {/* Rappel non bloquant de vérification d'email (masqué si vérifié / OAuth). */}
        {profile && profile.emailVerified === false ? <VerifyEmailBanner /> : null}
        <View className="flex-1">{renderScreen()}</View>
        {Voice && tab === 'add' ? <Voice.VoiceStage /> : null}
        {/* Barre masquée au clavier et sur les pages secondaires plein écran
            (réglages, abonnement). Fondu coupé sur Add Word (fond dégradé). */}
        {/* On masque la barre au clavier UNIQUEMENT là où un champ est en bas
            (quiz, recherche de collection…). Sur l'accueil (Add Word) le champ de
            recherche est en HAUT : masquer toute la barre + le chat à chaque focus
            donnait l'impression que la nav-bar « disparaissait » par intermittence. */}
        {(kbOpen && tab !== 'add') || tab === 'settings' || tab === 'import'
          || tab === 'legal' || tab === 'terms' || tab === 'privacy' || tab === 'support' || tab === 'credits' ? null : (
          // On garde la nav-bar sur Add Word même clavier ouvert, mais on masque
          // le CHAT (showChar) tant que le clavier est là : sinon il chevauche le
          // champ de recherche (surtout en web mobile) et gêne la saisie.
          <TabBar active={tab} onChange={setTab} showChar={tab === 'add' && !kbOpen} captured={capturedCount} />
        )}
        {/* Le chat écoute : rester appuyé, glisser vers une langue, parler, relâcher. */}
        {Voice && tab === 'add' && !kbOpen && !voiceBlocked && !showCoachmarks ? (
          <Voice.default langs={[profile?.native_lang || 'en', profile?.learning_lang || 'zh']} onWord={(word, lang) => setSpoken({ word, lang })} />
        ) : null}
        {/* Coachmarks post-onboarding : bulles directionnelles pointant l'icône
            compte (stats) puis l'onglet Duels (amis). Home uniquement. */}
        <Coachmarks visible={showCoachmarks && tab === 'add'} onDone={() => setShowCoachmarks(false)} />
        {/* Visio plein-écran — overlay au-dessus de tout, TabBar masquée. */}
        {videoCallLesson != null && (
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
            <VideoCallScreen lessonId={typeof videoCallLesson === 'object' ? videoCallLesson.id : videoCallLesson} onBack={() => setVideoCallLesson(null)} />
          </View>
        )}
      </View>
    );
  }

  return (
    <LangContext.Provider value={{ lang, t: makeT(lang), setLang }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        {renderBody()}
        <BootScreen busy={booting} zoom={!flow && !slowStart && !showWelcome} />
        <RedEnvelopeReceivedPopup
          visible={envelopes.length > 0}
          envelopes={envelopes}
          onClose={() => { markEnvelopesSeen().catch(() => {}); setEnvelopes([]); }}
        />
        <PremiumLimitPopup
          feature={paywall}
          onClose={() => setPaywall(null)}
          onGoPremium={() => {
            setPaywall(null);
            if (tab !== 'pricing') { setBankReturn(tab); setTab('pricing'); }
          }}
        />
        <EarnCoinsPopup visible={needCoins} onClose={() => setNeedCoins(false)} />
        <UpdateAvailablePopup url={updateUrl} onClose={() => setUpdateUrl(null)} />
        <TrophyUnlockedSheet
          visible={trophyQueue.length > 0}
          trophies={trophyQueue}
          onClose={() => setTrophyQueue([])}
          onViewAll={() => { setTrophyQueue([]); setBankReturn(tab); setTab('trophies'); }}
        />
        <InstagramPromoSheet visible={showIg} onClose={dismissIg} onFollow={dismissIg} />
        <BottomSheet
          visible={notifSheet && tab === 'add' && !flow && !showCoachmarks && !showIg && !trophyQueue.length && !envelopes.length && !paywall && !needCoins && !updateUrl}
          onClose={() => { setNotifSheet(false); snooze(); }}
        >
          <NotifAsk where="open" always style={{ alignSelf: 'center', marginBottom: 8 }} onDone={(r) => setTimeout(() => setNotifSheet(false), r === 'on' ? 1400 : 0)} />
        </BottomSheet>
        {/* Attend son tour : jamais par-dessus un tutoriel ou un autre popup. */}
        <ReviewPromptSheet visible={showReview && !flow && !showCoachmarks && !showIg && !trophyQueue.length && !envelopes.length && !paywall && !needCoins && !updateUrl} onClose={() => setShowReview(false)} />
      </SafeAreaProvider>
    </LangContext.Provider>
  );
}

// Enveloppé par Sentry (ErrorBoundary + capture des crashs). Dégrade en App brut
// si Sentry est indisponible (build sans le module natif / DSN non configuré).
export default wrapApp(App);
