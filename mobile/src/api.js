// Client API mobile.
// ⚠️ En natif, "localhost" = le téléphone, PAS ton Mac. Mets l'IP LAN de ta
// machine (téléphone + Mac sur le même Wi-Fi), ou l'URL de prod.
//   macOS : ipconfig getifaddr en0   →  ex. http://192.168.1.20:3000
import { forgetPages } from './pageCache';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// Résolution de l'URL de l'API :
//  1. EXPO_PUBLIC_API_BASE (défini au build) l'emporte toujours → prod / natif.
//  2. Web servi par Express (same-origin) → '' : les requêtes partent en /api/…
//  3. Web en dev (expo start --web sur localhost) → localhost:3000.
//  4. Natif en dev → IP LAN du Mac (`ipconfig getifaddr en0`).
const ENV_BASE = process.env.EXPO_PUBLIC_API_BASE;
const isLocalhostWeb =
  Platform.OS === 'web' &&
  typeof location !== 'undefined' &&
  (location.hostname === 'localhost' || location.hostname === '127.0.0.1');

export const API_BASE =
  ENV_BASE != null && ENV_BASE !== ''
    ? ENV_BASE
    : Platform.OS === 'web'
      ? (isLocalhostWeb ? 'http://localhost:3000' : '') // same-origin en prod
      : 'https://app.jiayou.fr'; // natif : défaut = prod (OTA-safe). Pour du dev
        // local, définis EXPO_PUBLIC_API_BASE (ex: http://192.168.1.3:3000).

const TOKEN_KEY = 'jiayou_token';
const isWeb = Platform.OS === 'web';

// Stockage du token : SecureStore en natif, localStorage sur web
// (SecureStore n'existe pas dans le navigateur).
//
// Le token est gardé en mémoire dès qu'il est connu : le coffre du téléphone peut échouer ou ne
// pas répondre (clés Android réinitialisées, téléphone encore verrouillé), et l'app ne doit ni
// rester bloquée au démarrage, ni déconnecter la personne pour ça.
const STORE_TIMEOUT_MS = 4000;
let memToken; // undefined = pas encore lu
export const bounded = (p) => {
  let timer;
  return Promise.race([p, new Promise((_, no) => { timer = setTimeout(() => no(new Error('storage timeout')), STORE_TIMEOUT_MS); })])
    .finally(() => clearTimeout(timer));
};

export async function getToken() {
  if (memToken !== undefined) return memToken;
  for (let i = 0; i < 2; i++) {
    try {
      const t = isWeb
        ? (typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null)
        : await bounded(SecureStore.getItemAsync(TOKEN_KEY));
      if (memToken === undefined) memToken = t || null; // une connexion a pu se faire entre-temps
      return memToken;
    } catch { /* un 2e essai, puis écran de connexion */ }
  }
  return memToken ?? null; // illisible : on n'efface rien, le prochain lancement réessaiera
}

export async function setToken(token) {
  forgetAccountData();
  memToken = token || null;
  try {
    if (isWeb) {
      if (typeof localStorage === 'undefined') return;
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } else if (token) await bounded(SecureStore.setItemAsync(TOKEN_KEY, token));
    else await bounded(SecureStore.deleteItemAsync(TOKEN_KEY));
  } catch { /* la session tient en mémoire jusqu'à la fermeture de l'app */ }
}

// Code de parrainage capté depuis l'URL (?ref=) à la première visite. On le
// PERSISTE car l'inscription passe par un redirect Google OAuth qui efface la
// query : il faut le retrouver au moment de l'onboarding pour créditer le
// parrain. Nettoyé une fois l'onboarding terminé.
const REF_KEY = 'jiayou_pending_ref';

export async function getPendingRef() {
  try {
    if (isWeb) return typeof localStorage !== 'undefined' ? localStorage.getItem(REF_KEY) : null;
    return await SecureStore.getItemAsync(REF_KEY);
  } catch { return null; }
}

export async function setPendingRef(code) {
  try {
    if (isWeb) { if (typeof localStorage !== 'undefined') localStorage.setItem(REF_KEY, code); return; }
    await SecureStore.setItemAsync(REF_KEY, code);
  } catch { /* noop */ }
}

export async function clearPendingRef() {
  try {
    if (isWeb) { if (typeof localStorage !== 'undefined') localStorage.removeItem(REF_KEY); return; }
    await SecureStore.deleteItemAsync(REF_KEY);
  } catch { /* noop */ }
}

// Paywall global : les réponses d'erreur des limites du plan gratuit portent
// `upgradeRequired: true` (+ `feature`). On notifie un handler unique enregistré
// par App.js → une popup « Go Premium » s'affiche à la racine, AU-DESSUS de toutes
// les autres popups (le message d'erreur inline était sinon caché derrière elles).
let upgradeHandler = null;
export function setUpgradeHandler(fn) { upgradeHandler = fn; }
// Ouvre le paywall à la demande (fonctionnalité premium touchée côté client, sans
// même appeler l'API — ex. entrer en mode multi-sélection sans être premium).
export function notifyUpgrade(feature = 'default', data = {}) {
  if (upgradeHandler) { try { upgradeHandler(feature, data); } catch { /* noop */ } }
}

// Solde insuffisant (402 `insufficient`) : il n'existe pas d'achat de pièces →
// on affiche une popup « comment gagner des pièces » (mêmes raisons que le paywall).
let coinsHandler = null;
export function setCoinsHandler(fn) { coinsHandler = fn; }
// Déclenche la popup « comment gagner des pièces » à la demande (ex. bouton
// d'achat pressé sans fonds suffisants, sans même appeler l'API).
export function notifyNeedCoins(data = {}) {
  if (coinsHandler) { try { coinsHandler(data); } catch { /* noop */ } }
}

// Token mort : une requête AUTHENTIFIÉE qui renvoie 401 = token expiré (TTL 30 j)
// ou invalide (secret serveur changé). On purge le token et on notifie App.js pour
// forcer le retour à l'écran de login — sinon "session fantôme" : `authed` reste
// vrai (un token existe en storage) mais tous les appels échouent, sans issue.
// N.B. : un échec RÉSEAU fait throw `fetch` AVANT ce bloc → la session est
// préservée (app hors-ligne reste utilisable). Seul un vrai 401 déconnecte.
let unauthorizedHandler = null;
export function setUnauthorizedHandler(fn) { unauthorizedHandler = fn; }

// Timeout dur par requête : sans lui, `fetch` peut pendre indéfiniment sur un
// réseau lent/instable (ex. Chine) → l'app paraît figée. On coupe à 15 s.
const REQUEST_TIMEOUT_MS = 15000;
const BODY_TIMEOUT_MS = 30000; // puis pour recevoir le contenu (grosses listes sur réseau lent)

// Normalise un échec de couche réseau (offline / timeout / abort) en une erreur
// propre : plus de message brut Expo (« …offline. (at ExpoModulesCore/Promise.swift:56) »)
// affiché en rouge. `isOffline` permet aux écrans d'afficher un empty state dédié ;
// ErrorRetry ignore de toute façon `message` et montre un texte localisé générique.
function offlineError(orig) {
  const err = new Error('No internet connection. Please check your network and try again.');
  err.isOffline = true;
  err.original = orig;
  return err;
}

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  let token = null;
  if (auth) {
    token = await getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  // Un fetch borné par un AbortController (timeout). `finally` nettoie le timer.
  const doFetch = async () => {
    const controller = new AbortController();
    let timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const r = await fetch(`${API_BASE}${path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(), BODY_TIMEOUT_MS);
      // Contenu illisible → {} ; coupure en pleine lecture d'un GET → échec réseau (réessayé).
      const data = await r.json().catch((e) => { if (method === 'GET' && e?.name !== 'SyntaxError') throw e; return {}; });
      return { res: r, data };
    } finally {
      clearTimeout(timer);
    }
  };
  let res; let data;
  try {
    ({ res, data } = await doFetch());
  } catch (e) {
    // Échec réseau / timeout : UN seul réessai, et UNIQUEMENT pour les GET
    // (idempotents). On ne rejoue jamais un POST/PUT/DELETE → pas de double envoi
    // (achat, création de pack, envoi de coins…).
    if (method === 'GET') {
      try { ({ res, data } = await doFetch()); } catch (e2) { throw offlineError(e2); }
    } else { profileAt = 0; throw offlineError(e); } // l'écriture a pu passer malgré la coupure
  }
  if (method !== 'GET') profileAt = 0;
  if (!res.ok) {
    // Token mort sur une requête authentifiée → purge + logout global. Les
    // endpoints de login/register passent `auth:false` : leurs 401 (mauvais
    // identifiants) ne déclenchent donc PAS de déconnexion.
    // Seulement si c'est bien le token courant : la réponse tardive d'une ancienne session
    // ne doit pas couper celle qui vient de s'ouvrir.
    if (res.status === 401 && auth && token === (await getToken())) {
      if (token) await setToken(null);
      if (unauthorizedHandler) { try { unauthorizedHandler(); } catch { /* noop */ } }
    }
    // Limite du plan gratuit → paywall global (avant de throw, pour qu'il
    // s'affiche même si l'appelant avale l'erreur silencieusement).
    if (data && data.upgradeRequired && upgradeHandler) {
      try { upgradeHandler(data.feature || 'default', data); } catch { /* noop */ }
    } else if (data && data.insufficient && coinsHandler) {
      try { coinsHandler(data); } catch { /* noop */ }
    }
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data; // ex. { missing: [...] } pour la création de pack
    throw err;
  }
  return data;
}

export function getAppVersion() {
  return request('/api/m/app-version', { auth: false });
}

export function login(email, password) {
  return request('/api/auth/token', { method: 'POST', body: { email, password }, auth: false });
}

// Email-first : renvoie { step: 'signup' | 'login' | 'google_only' }.
export function checkEmail(email) {
  return request('/api/auth/check-email', { method: 'POST', body: { email }, auth: false });
}

// Création d'un compte email/mot de passe → { token, user }.
export function register(email, password, ref) {
  return request('/api/auth/register', { method: 'POST', body: { email, password, ref: ref || undefined }, auth: false });
}

// Renvoie l'email de vérification au compte connecté (nudge de vérification).
export function resendVerification() {
  return request('/api/m/resend-verification', { method: 'POST' });
}

// ── Réinitialisation de mot de passe (endpoints web, sans session) ───────────
export function forgotPassword(email) {
  return request('/auth/forgot-password', { method: 'POST', body: { email }, auth: false });
}
export function verifyResetToken(token) {
  return request(`/auth/verify-reset-token?token=${encodeURIComponent(token)}`, { auth: false });
}
export function resetPassword(token, newPassword) {
  return request('/auth/reset-password', { method: 'POST', body: { token, newPassword }, auth: false });
}

export function loginWithApple(identityToken, name, ref) {
  return request('/api/auth/apple-token', { method: 'POST', body: { identity_token: identityToken, name, ref: ref || undefined }, auth: false });
}

export function loginWithGoogle(idToken, ref) {
  return request('/api/auth/google-token', { method: 'POST', body: { id_token: idToken, ref: ref || undefined }, auth: false });
}

// Client ID Google (le MÊME web client ID que le backend GOOGLE_CLIENT_ID,
// sinon l'audience du token ne matche pas). Exposé à l'app via EXPO_PUBLIC_*.
// Client web Google (public, identique web + natif). Défaut en dur → Google
// marche même si l'env manque dans une update OTA. Override via EXPO_PUBLIC_*.
export const GOOGLE_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID
  || '722514557052-eovl2qc7jiu7ai8h4b6bje1j4vk7dsvn.apps.googleusercontent.com';

// Client iOS Google (obligatoire pour le login natif iOS + l'URL scheme du build).
// Différent du client web : c'est celui déclaré pour le bundle fr.jiayou.app.
export const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID
  || '722514557052-iu88tafpkm7tef0a1njda1053bf8dtg2.apps.googleusercontent.com';

// Le solde change après une écriture (quiz, achat, capture…) ou côté serveur (duel, enveloppe).
// On ne recharge donc le profil au changement d'onglet que s'il a pu bouger.
const PROFILE_MAX_AGE_MS = 3 * 60 * 1000;
let profileAt = 0; // 0 = à recharger
export function profileIsStale() { return Date.now() - profileAt > PROFILE_MAX_AGE_MS; }

export function getMe() { return request('/api/m/me'); }

// Réservé à App.js, qui met à jour le solde de l'en-tête : les écrans qui lisent le profil
// pour eux passent par getMe(), sinon ils feraient croire que l'en-tête est à jour.
export async function getHeaderProfile() {
  const at = Date.now();
  profileAt = at; // posé au départ : une écriture PENDANT la lecture le remet à 0
  try {
    return await getMe();
  } catch (e) {
    if (profileAt === at) profileAt = 0;
    throw e;
  }
}

// ── Plateforme professeur (JWT) ──────────────────────────────────────────────
export function teacherOverview() { return request('/api/m/teacher/overview'); }
export function teacherClasses() { return request('/api/m/teacher/classes'); }
export function teacherCreateClass(name) { return request('/api/m/teacher/classes', { method: 'POST', body: { name } }); }
export function teacherClass(id) { return request(`/api/m/teacher/classes/${id}`); }
export function teacherDeleteClass(id) { return request(`/api/m/teacher/classes/${id}`, { method: 'DELETE' }); }
export function teacherRevokeStudent(classId, studentId) { return request(`/api/m/teacher/classes/${classId}/students/${studentId}/revoke`, { method: 'POST' }); }
export function teacherClassLessons(id) { return request(`/api/m/teacher/classes/${id}/lessons`); }
export function teacherCreateLesson(classId, payload) { return request(`/api/m/teacher/classes/${classId}/lessons`, { method: 'POST', body: payload }); }
export function teacherLessonProgress(lessonId) { return request(`/api/m/teacher/lessons/${lessonId}/progress`); }

// ── Messagerie prof ↔ élève (1:1, texte) ──────────────────────────────────────
export function getConversations() { return request('/api/m/messages'); }
export function openConversation(peerId) { return request('/api/m/messages/open', { method: 'POST', body: { peer_id: peerId } }); }
export function getMessages(convId, after = 0) { return request(`/api/m/messages/${convId}?after=${after || 0}`); }
export function sendMessage(convId, body) { return request(`/api/m/messages/${convId}`, { method: 'POST', body: { body } }); }
export function teacherDeleteLesson(lessonId) { return request(`/api/m/teacher/lessons/${lessonId}`, { method: 'DELETE' }); }
export function teacherUpdateLesson(lessonId, payload) { return request(`/api/m/teacher/lessons/${lessonId}`, { method: 'PATCH', body: payload }); }
export function teacherLookupWords(words) { return request('/api/m/teacher/mots/lookup', { method: 'POST', body: { words } }); }
export function teacherSendTask(payload) { return request('/api/m/teacher/send-task', { method: 'POST', body: payload }); }
// Fin de cours par IA (POC) : transcript collé → { summary, words } (DeepSeek).
export function teacherLessonRecap(transcript, nativeLang) { return request('/api/m/teacher/lesson-recap', { method: 'POST', body: { transcript, nativeLang } }); }
export function teacherStudentClassContext(studentId) { return request(`/api/m/teacher/students/${studentId}/class-context`); }
export function teacherStudents() { return request('/api/m/teacher/students'); }
export function teacherGetProfile() { return request('/api/m/teacher/profile'); }
export function teacherSaveProfile(payload) { return request('/api/m/teacher/profile', { method: 'POST', body: payload }); }
// Rail B : onboarding Stripe Connect (payouts prof) + statut.
export function teacherConnectOnboard(returnUrl) { return request('/api/m/teacher/connect/onboard', { method: 'POST', body: { returnUrl } }); }
export function teacherConnectStatus() { return request('/api/m/teacher/connect/status'); }
// Rail B Phase 3 : gains du prof (reversés + à venir).
export function teacherEarnings() { return request('/api/m/teacher/earnings'); }

// Onboarding : sauve le profil (rôle, nom, pays, direction, langue) + marque fini.
// `ref` optionnel = code de parrainage capté côté client.
export function completeOnboarding(payload) {
  return request('/api/m/onboarding', { method: 'POST', body: payload });
}

// Marque le tutoriel comme vu.
export function completeTutorial() {
  return request('/api/m/tutorial-complete', { method: 'POST' });
}

export function getWallet() {
  return request('/api/m/wallet');
}

// ── Red envelopes ──
export function searchUsers(q) {
  return request(`/api/m/users/search?q=${encodeURIComponent(q)}`);
}
// Admin-only : stats d'activité + rétention/churn hebdo (403 si non-admin).
// Message depuis Réglages → « Reach us » : { kind, message, platform, app_version }.
export function sendFeedback(body) {
  return request('/api/m/feedback', { method: 'POST', body });
}

export function getAdminStats() {
  return request('/api/m/admin/stats');
}
export function sendRedEnvelope({ recipientId, amount, message }) {
  return request('/api/m/bank/red-envelope', { method: 'POST', body: { recipientId, amount, message } });
}
export function getUnseenEnvelopes() {
  return request('/api/m/red-envelopes/unseen');
}
export function markEnvelopesSeen() {
  return request('/api/m/red-envelopes/seen', { method: 'POST' });
}

// ── Notifications (centre 🔔) ──
export function getNotifications() {
  return request('/api/m/notifications');
}
export function markNotificationsRead() {
  return request('/api/m/notifications/read', { method: 'POST' });
}

// ── Import en masse ──
export function importPreview(text, direction) {
  return request('/api/m/import/preview', { method: 'POST', body: { text, direction } });
}
export function importCommit(words) {
  invalidateCollection();
  return request('/api/m/import/commit', { method: 'POST', body: { words } });
}

// ── JiaStore (marketplace) ──
export function getMarketPacks({ q = '', min = '', max = '', sort = 'recent', learning = '', native = '' } = {}) {
  const qs = new URLSearchParams();
  if (q) qs.set('q', q);
  if (min !== '' && min != null) qs.set('min', String(min));
  if (max !== '' && max != null) qs.set('max', String(max));
  if (sort) qs.set('sort', sort);
  // Onboarding : langues encore non persistées → prévisualiser la paire choisie.
  if (learning) qs.set('learning', learning);
  if (native) qs.set('native', native);
  const s = qs.toString();
  return request(`/api/m/market/packs${s ? `?${s}` : ''}`);
}

export function getMarketPack(id) {
  return request(`/api/m/market/packs/${id}`);
}

export function buyMarketPack(id) {
  invalidateCollection(); // l'achat ajoute les mots du pack à la collection
  return request(`/api/m/market/packs/${id}/buy`, { method: 'POST' });
}

export function planPack(text, lang) {
  return request('/api/m/market/packs/plan', { method: 'POST', body: { text, lang } });
}

export function createPack({ title, description, price, text, translations, acquire, packId, swap, lang, cover_color, cover_icon }) {
  if (acquire) invalidateCollection(); // « acquire » ajoute les mots à la collection
  return request('/api/m/market/packs', {
    method: 'POST',
    body: { title, description, price, text, translations, acquire, packId, swap, lang, cover_color, cover_icon },
  });
}

export function getMyPacks() {
  return request('/api/m/market/my-packs');
}

// Booste (met en avant) SON pack pendant `hours` heures (débité en coins), avec
// une remise TEMPORAIRE optionnelle sur le prix (`discountPct`, 0 = aucune).
export function promotePack(id, hours, discountPct = 0) {
  return request(`/api/m/market/packs/${id}/promote`, { method: 'POST', body: { hours, discountPct } });
}

export function getPurchasedPacks() {
  return request('/api/m/market/purchased-packs');
}

export function updatePack(id, { title, description, price }) {
  return request(`/api/m/market/packs/${id}`, { method: 'PUT', body: { title, description, price } });
}

export function deletePack(id) {
  return request(`/api/m/market/packs/${id}`, { method: 'DELETE' });
}

// Cache mémoire de la collection : elle est rechargée à CHAQUE ouverture de
// l'onglet, or c'est le plus gros payload DB→serveur (toute la liste possédée).
// On sert le cache tant qu'il est frais (TTL court) ; toute mutation locale
// (ajout/édition/suppression de mot, quiz, achat de pack, import) l'invalide
// via invalidateCollection() → pas de données périmées au-delà du TTL.
let _collectionCache = null; // { data, ts }
const COLLECTION_TTL_MS = 90 * 1000;
export function invalidateCollection() { _collectionCache = null; }

// Lecture immédiate (sans attendre) si la collection vient d'être chargée.
export function freshCollection() {
  return _collectionCache && Date.now() - _collectionCache.ts < COLLECTION_TTL_MS ? _collectionCache.data : null;
}
// Trophées : catalogue + progression + déblocage/crédit (calculé serveur).
export async function getTrophies() {
  const d = await request('/api/m/trophies');
  if (d?.newlyUnlocked?.length) profileAt = 0; // la lecture débloque et crédite
  return d;
}

// Drawer « suivez-nous sur Instagram » : marque comme vu (1×/user).
export function markIgPromoSeen() {
  return request('/api/m/promo/instagram/seen', { method: 'POST' });
}

export async function getCollection({ force = false } = {}) {
  const now = Date.now();
  if (!force && _collectionCache && now - _collectionCache.ts < COLLECTION_TTL_MS) {
    // Clone superficiel du tableau (les objets mot restent en lecture seule) pour
    // éviter tout partage de référence entre montages successifs de l'écran.
    return { ..._collectionCache.data, words: (_collectionCache.data.words || []).slice() };
  }
  const d = await request('/api/m/collection');
  _collectionCache = { data: d, ts: now };
  return { ...d, words: (d.words || []).slice() };
}

export function searchWords(q) {
  return request(`/api/m/search?q=${encodeURIComponent(q)}`);
}

export function getPinyin(cn) {
  return request(`/api/m/pinyin?cn=${encodeURIComponent(cn)}`);
}

// Suggestion de traduction anglaise d'un mot chinois (base curée + CC-CEDICT).
export function getTranslation(cn) {
  return request(`/api/m/translate?cn=${encodeURIComponent(cn)}`);
}

export function captureWord(id, meaningId) {
  invalidateCollection();
  return request(`/api/m/words/${id}/capture`, { method: 'POST', body: meaningId != null ? { meaning_id: meaningId } : {} });
}

// Crée un nouveau mot (chinese + english requis) et le capture (coûte 3 coins).
export function createWord(fields) {
  invalidateCollection();
  return request('/api/m/words', { method: 'POST', body: fields });
}

// Onboarding : ajoute ~10 mots simples à la collection (GRATUIT, idempotent).
// Renvoie { ids, words } pour lancer un premier quiz.
export function addStarterWords() {
  invalidateCollection();
  return request('/api/m/onboarding/starter-words', { method: 'POST', body: {} });
}

export function updateWord(id, fields) {
  invalidateCollection();
  return request(`/api/m/words/${id}`, { method: 'PUT', body: fields });
}

export function deleteWord(id, meaningId) {
  invalidateCollection();
  const q = meaningId != null ? `?meaning_id=${meaningId}` : '';
  return request(`/api/m/words/${id}${q}`, { method: 'DELETE' });
}

// Suppression en masse (premium). Par liste d'ids OU par pack (« forget pack »).
export function bulkDeleteWords(ids) {
  invalidateCollection();
  return request('/api/m/words/bulk-delete', { method: 'POST', body: { ids } });
}
export function forgetPack(packId) {
  invalidateCollection();
  return request('/api/m/words/bulk-delete', { method: 'POST', body: { packId } });
}

export function getCharacter(ch) {
  return request(`/api/m/character/${encodeURIComponent(ch)}`);
}

export function getMentors() {
  return request('/api/m/mentors');
}

export function joinClass(code) {
  return request('/api/m/classes/join', { method: 'POST', body: { code } });
}

// Mentors rejoints + tasks en cours (page account & quiz).
export function getStudentClasses() {
  return request('/api/m/student/classes');
}

export function getLesson(lessonId) {
  return request(`/api/m/student/lessons/${lessonId}`);
}

// Historique complet des cours reçus (terminés + profs quittés) — page « Mes cours ».
export function getStudentHistory() {
  return request('/api/m/student/history');
}

export function leaveMentor(teacherId) {
  return request(`/api/m/student/mentors/${teacherId}/leave`, { method: 'POST' });
}

// Page « mon prof » (côté élève) : identité + stats + classes + cours à venir + ma note.
export function getStudentMentor(teacherId) {
  return request(`/api/m/student/mentors/${teacherId}/overview`);
}
export function rateMentor(teacherId, rating, comment) {
  return request(`/api/m/student/mentors/${teacherId}/rate`, { method: 'POST', body: { rating, comment } });
}

export function startTask(lessonId) {
  return request(`/api/m/student/tasks/${lessonId}/start`, { method: 'POST' });
}

export function saveTaskResult(lessonId, score, total, coins) {
  return request(`/api/m/student/tasks/${lessonId}/result`, { method: 'POST', body: { score, total, coins } });
}

export function getAccount() {
  return request('/api/m/account');
}

export function updateAccount(fields) {
  return request('/api/m/account', { method: 'PUT', body: fields });
}

// Récap annuel "Jiayou Wrap Up" (carte partageable).
export function getWrapped() {
  return request('/api/m/wrapped');
}

// Cache mémoire des réglages : préchargé depuis la page Compte pour que
// l'ouverture des Réglages (slide) soit instantanée, sans spinner.
let _settingsCache = null;

// Autre compte ou autre parcours : plus rien de ce qui est en mémoire n'est valable.
function forgetAccountData() {
  _settingsCache = null;
  invalidateCollection();
  forgetPages();
}
export function getCachedSettings() { return _settingsCache; }
export function prefetchSettings() { getSettings().catch(() => {}); }

export async function getSettings() {
  const d = await request('/api/m/settings');
  _settingsCache = d;
  return d;
}

export async function updateSettings(fields) {
  const d = await request('/api/m/settings', { method: 'PATCH', body: fields });
  // Garde le cache à jour pour un prochain retour dans les réglages.
  if (_settingsCache) _settingsCache = { ..._settingsCache, ...fields };
  return d;
}

// Ferme les autres appareils ; celui-ci continue avec le nouveau jeton.
export async function changePassword(current, password) {
  const d = await request('/api/m/account/password', { method: 'POST', body: { current, password } });
  const settings = _settingsCache;
  await setToken(d.token);
  _settingsCache = settings;
}

export function deleteAccount() {
  return request('/api/m/account/delete', { method: 'DELETE' });
}

// Export RGPD (portabilité). Renvoie l'objet JSON des données perso — SANS la
// collection de vocabulaire (exclusion volontaire côté serveur).
export function exportAccountData() {
  return request('/api/m/account/export');
}

// Langues apprenables (réactif : reflète les langues enregistrées ayant du contenu).
export function getLanguages() {
  return request('/api/m/languages');
}

// ── Learning paths (parcours d'apprentissage multi-langues) ──────────────────
export function getLearningPaths() {
  return request('/api/m/learning-paths');
}
// Créer un parcours = l'activer aussitôt (renvoie {path, active}).
export async function createLearningPath({ learning_lang, native_lang, title }) {
  const d = await request('/api/m/learning-paths', { method: 'POST', body: { learning_lang, native_lang, title } });
  forgetAccountData(); // la paire active a changé
  return d;
}
export async function updateLearningPath(id, fields) {
  const d = await request(`/api/m/learning-paths/${id}`, { method: 'PATCH', body: fields });
  forgetAccountData();
  return d;
}
export async function activateLearningPath(id) {
  const d = await request(`/api/m/learning-paths/${id}/activate`, { method: 'POST' });
  forgetAccountData();
  return d;
}

export function getDuels() {
  return request('/api/m/duels');
}

export function getReferral() {
  return request('/api/m/referral');
}

// Valide un code de parrainage saisi à l'inscription → { valid, self, name }.
export function checkReferral(code) {
  return request(`/api/m/referral/check?code=${encodeURIComponent(code)}`);
}

export function searchDuelPlayers(q) {
  return request(`/api/m/duels/players?q=${encodeURIComponent(q)}`);
}

// Adversaire au hasard, de niveau proche. `exclude` = ids déjà proposés.
export function getRandomOpponent({ need, exclude = [] }) {
  return request(`/api/m/duels/random-opponent?need=${need}&exclude=${exclude.join(',')}`);
}

// Adversaires déjà affrontés (suggestions du popup "Start a duel").
export function getRecentOpponents() {
  return request('/api/m/duels/recent-opponents');
}

export function createDuel(fields) {
  return request('/api/m/duels/create', { method: 'POST', body: fields });
}

export function getDuel(id) {
  return request(`/api/m/duels/${id}`);
}

export function submitDuelScore(id, score) {
  return request(`/api/m/duels/${id}/submit`, { method: 'POST', body: { score } });
}

export function getLeaderboard() {
  return request('/api/m/leaderboard');
}

// Profil public d'un joueur (ouvert depuis le leaderboard).
export function getUserProfile(id) {
  return request(`/api/m/users/${id}`);
}

// Portail de facturation Stripe (gérer / annuler l'abonnement premium).
export function getBillingPortal() {
  return request('/api/m/billing-portal', { method: 'POST' });
}

// Session Stripe Checkout (web) : renvoie l'URL pour aller DIRECTEMENT au paiement.
// `plan` = 'monthly' (défaut) | 'yearly'.
export function createCheckout(returnUrl, plan) {
  return request('/api/m/create-checkout', { method: 'POST', body: { returnUrl, plan } });
}

// Checkout Stripe de l'abonnement PROF (teacher_pro), web. `plan` = 'monthly'|'yearly'.
export function createTeacherCheckout(plan, returnUrl) {
  return request('/api/m/teacher/create-checkout', { method: 'POST', body: { plan, returnUrl } });
}

// Montants réels des prix Stripe (affichage web). → { premium:{monthly,yearly}, teacher:{...} }
// chaque entrée = { amount, currency, interval } ou null.
export function getBillingPrices() {
  return request('/api/m/billing/prices', { method: 'GET' });
}

// Resync live de l'abonnement depuis Stripe → { isPremium, cancelAtPeriodEnd, currentPeriodEnd }.
export function refreshSubscription() {
  return request('/api/m/subscription/refresh', { method: 'POST' });
}

// Synchronise le premium directement depuis l'API RevenueCat (secours quand le
// webhook n'a pas encore écrit) → { synced, active, expires }.
export function syncRevenueCat() {
  return request('/api/m/subscription/rc-sync', { method: 'POST' });
}

// Enregistre le token Expo Push de l'appareil pour les notifications natives.
export function savePushToken(token) {
  // Fuseau de l'appareil : sert au push quotidien (trigger « après 20h local »).
  let timezone; try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* noop */ }
  return request('/api/m/push-token', { method: 'POST', body: { token, timezone } });
}

// Signale au serveur qu'une notification a été touchée (taux de clic, page stats admin).
export function markPushOpened(pushId) {
  return request('/api/m/push-opened', { method: 'POST', body: { pushId } });
}

export function getQuizWords(count = 10) {
  return request(`/api/m/quiz?count=${count}`);
}

// Les 10 mots du « quiz du jour » (ouvert depuis le push quotidien) → { mode, ids }.
export function getDailyQuiz() {
  return request('/api/m/quiz/daily');
}

// Mots d'un quiz scoré : filtrés par type/nombre/HSK/difficulté, ou liste `ids`
// explicite (quick quiz sur les mots difficiles).
export function getQuizPlayWords({ type = 'pinyin', count = 20, hsk = 'all', levels = [], ids, packId }) {
  if (ids && ids.length) {
    return request(`/api/m/quiz/words?type=${encodeURIComponent(type)}&ids=${encodeURIComponent(ids.join(','))}`);
  }
  if (packId) {
    return request(`/api/m/quiz/words?type=${encodeURIComponent(type)}&count=${count}&packId=${packId}`);
  }
  const lv = (levels || []).length ? `&levels=${encodeURIComponent(levels.join(','))}` : '';
  const qs = `type=${encodeURIComponent(type)}&count=${count}&hsk=${encodeURIComponent(hsk)}${lv}`;
  return request(`/api/m/quiz/words?${qs}`);
}

// Packs entraînables (créés ∪ achetés) pour la section "Train on a pack".
export function getQuizPacks() {
  return request('/api/m/quiz/packs');
}

// Mots difficiles à retravailler (section "Your difficulties").
export function getDifficultWords() {
  return request('/api/m/difficult-words');
}

// Stats de quiz (section "My statistics" de la page quiz).
export function getQuizStats() {
  return request('/api/m/quiz/stats');
}

// Enregistre le quiz (score, résultats par mot) → renvoie les coins gagnés.
// Les scores des mots changent → la collection (triée par score) est invalidée.
export function saveQuiz(payload) {
  invalidateCollection();
  return request('/api/m/quiz/save', { method: 'POST', body: payload });
}

// ── Agenda prof — modèle « semaine type » ────────────────────────────────────
// Prof : édite sa semaine type (dispos récurrentes) + voit ses cours à venir.
export function getTeacherAvailability() {
  return request('/api/m/teacher/availability');
}
export function setTeacherAvailability(blocks) {
  // On envoie le fuseau du prof : ses heures de dispo sont locales à ce fuseau.
  let timezone; try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* noop */ }
  return request('/api/m/teacher/availability', { method: 'PUT', body: { blocks, timezone } });
}
// Essai : créneaux réservables d'un mentor + réservation (sans adhésion).
export function getMentorSlots(id) {
  return request(`/api/m/mentors/${id}/slots`);
}
export function bookTrial(id, startsAt) {
  return request(`/api/m/mentors/${id}/book-trial`, { method: 'POST', body: { starts_at: startsAt } });
}
// Essai payant (prix unique 6€) : crée la session Stripe Checkout → { url }.
export function buyTrial(id, returnUrl) {
  return request(`/api/m/mentors/${id}/trial/checkout`, { method: 'POST', body: { returnUrl } });
}
// « Join the teacher » : après le cours d'essai, matérialise la relation (classe 1:1).
export function joinTeacher(id) {
  return request(`/api/m/mentors/${id}/join`, { method: 'POST' });
}
export function getTeacherLessons() {
  return request('/api/m/teacher/lessons');
}
export function updateTeacherLesson(id, payload) {
  return request(`/api/m/teacher/slots/${id}`, { method: 'PUT', body: payload });
}
export function deleteTeacherLesson(id) {
  return request(`/api/m/teacher/slots/${id}`, { method: 'DELETE' });
}
// Élève : créneaux réservables dérivés + réservation / annulation.
export function getStudentSlots(teacherId) {
  return request(`/api/m/student/slots${teacherId ? `?teacherId=${teacherId}` : ''}`);
}
export function bookSlot(teacherId, startsAt) {
  return request('/api/m/student/slots/book', { method: 'POST', body: { teacher_id: teacherId, starts_at: startsAt } });
}
// Rail B : solde de crédits de cours payants + tarif chez un prof.
export function getTeacherCredits(teacherId) {
  return request(`/api/m/student/mentors/${teacherId}/credits`);
}
// Rail B : achète un pack de N cours (Stripe Checkout) → { url }.
export function buyLessonPackage(teacherId, credits, returnUrl) {
  return request(`/api/m/student/mentors/${teacherId}/packages/checkout`, { method: 'POST', body: { credits, returnUrl } });
}
// Créneaux hebdo libres sur toute la durée (pour l'onglet « Recurring classes »).
export function getRecurringSlots(teacherId, weeks) {
  return request(`/api/m/student/slots/recurring?teacherId=${teacherId}&weeks=${weeks}`);
}
// Réserve une série hebdomadaire : même jour/heure, `weeks` occurrences (dont la 1re).
export function bookRecurringSlots(teacherId, startsAt, weeks) {
  return request('/api/m/student/slots/book-recurring', { method: 'POST', body: { teacher_id: teacherId, starts_at: startsAt, weeks } });
}
export function cancelSlotBooking(id) {
  return request(`/api/m/student/slots/${id}/cancel`, { method: 'POST' });
}
export function rescheduleSlotBooking(id, startsAt) {
  return request(`/api/m/student/slots/${id}/reschedule`, { method: 'POST', body: { starts_at: startsAt } });
}
export function getUpcomingSessions() {
  return request('/api/m/agenda/upcoming');
}

// Synchro calendrier externe (abonnement .ics). Renvoie { url, webcal, google }.
export function getCalFeed() {
  return request('/api/m/cal/feed');
}
// Régénère l'URL d'abonnement (révoque l'ancienne).
export function rotateCalFeed() {
  return request('/api/m/cal/feed/rotate', { method: 'POST' });
}

// Stats prof (page Profil) : élèves, cours donnés, note moyenne.
export function getTeacherStats() {
  return request('/api/m/teacher/stats');
}

// Dispos ponctuelles (par date) — s'ajoutent à la semaine type.
export function getTeacherDateSlots(date) {
  return request(`/api/m/teacher/date-slots?date=${encodeURIComponent(date)}`);
}
export function setTeacherDateSlots(date, hours) {
  return request('/api/m/teacher/date-slots', { method: 'PUT', body: { date, hours } });
}

// Détail d'un mentor (page profil côté élève) : profil complet + stats.
export function getMentor(id) {
  return request(`/api/m/mentors/${id}`);
}

// Visio : URL de la room Jitsi d'un cours (participants, dans la fenêtre horaire).
export function getLessonRoom(id) {
  return request(`/api/m/lesson/${id}/room`);
}

// Notes privées du prof pour un cours (slot). Lisible/éditable par le prof seul.
export function getLessonNote(id) {
  return request(`/api/m/lesson/${id}/note`);
}
export function saveLessonNote(id, body) {
  return request(`/api/m/lesson/${id}/note`, { method: 'PUT', body: { body } });
}

// Compte rendu IA d'un cours (status: pending|ready|none|error + summary + words).
export function getLessonRecap(id) {
  return request(`/api/m/lesson/${id}/recap`);
}
