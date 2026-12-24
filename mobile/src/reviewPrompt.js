// Demande d'avis sur les stores. Deux voies, selon ce que chaque OS garantit :
//  • openStoreReview() : ouvre la FICHE du store, sur la zone d'avis. Seule voie fiable
//    derrière un BOUTON (sheet Android, ligne « Noter l'app » des réglages).
//  • feuille native (expo-store-review) : l'OS décide seul de l'afficher ou non (quota)
//    et ne dit jamais s'il l'a fait → jamais derrière un bouton, il paraîtrait mort.
//    Utilisée sur iOS au bon moment, sans pré-question : Apple refuse les demandes
//    d'avis maison (guideline 5.6.1).
import { Platform, Linking } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// Interrupteur maître : `false` coupe les demandes automatiques partout, par OTA.
const REVIEW_PROMPT_ENABLED = true;

const isWeb = Platform.OS === 'web';

// Petit stockage local (miroir du token) : SecureStore en natif, localStorage sur
// web. Uniquement des flags non sensibles (compteur + date de dernière demande).
// v2 : l'ancien bouton n'ouvrait souvent rien et bloquait quand même la relance → on
// repart d'une clé neuve pour redemander à ces utilisateurs.
const ASKED_AT_KEY = 'jiayou_review_asked_at_v2'; // timestamp de la dernière demande
const POSITIVE_KEY = 'jiayou_review_positive';    // nb de moments positifs cumulés
const RATED_KEY = 'jiayou_review_store_opened';   // est allé sur la fiche → on n'insiste plus

const IOS_APP_ID = '6797261065';
const ANDROID_PACKAGE = 'fr.jiayou.app';
const STORE_URLS = Platform.OS === 'ios'
  ? [`itms-apps://apps.apple.com/app/id${IOS_APP_ID}?action=write-review`, `https://apps.apple.com/app/id${IOS_APP_ID}?action=write-review`]
  // https d'abord : Google Play l'intercepte, alors que market:// peut ouvrir le store
  // du fabricant (Xiaomi, Huawei…), où l'app n'existe pas.
  : [`https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}&showAllReviews=true`, `market://details?id=${ANDROID_PACKAGE}`];

async function readFlag(k) {
  try {
    if (isWeb) return typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null;
    return await SecureStore.getItemAsync(k);
  } catch { return null; }
}
async function writeFlag(k, v) {
  try {
    if (isWeb) { if (typeof localStorage !== 'undefined') localStorage.setItem(k, v); return; }
    await SecureStore.setItemAsync(k, v);
  } catch { /* noop */ }
}

// Module natif, ou null si le build installé ne l'embarque pas.
function nativeStoreReview() {
  if (isWeb) return null;
  // ⚠️ On NE require PAS expo-store-review tant que son module natif n'est pas dans
  // le build : sur la New Architecture ce require peut CRASHER EN DUR (non
  // rattrapable par try/catch), comme vu avec react-native-view-shot. On teste
  // d'abord la présence du natif via requireOptionalNativeModule (qui ne throw pas
  // et ne charge pas la lib). Sur le binaire actuel → null → dormant, aucun crash.
  try {
    const core = require('expo-modules-core');
    const present = typeof core.requireOptionalNativeModule === 'function'
      ? !!core.requireOptionalNativeModule('ExpoStoreReview')
      : !!(core.NativeModulesProxy && core.NativeModulesProxy.ExpoStoreReview);
    if (!present) return null;
    return require('expo-store-review');
  } catch { return null; }
}

// Quand demander : après de vrais bons moments, et rarement.
const MIN_POSITIVE_MOMENTS = 2;
const COOLDOWN_MS = 60 * 24 * 60 * 60 * 1000; // 60 jours entre deux demandes
const DEFAULT_MIN_SCORE_RATIO = 0.6;          // quiz « réussi » = ≥ 60 %
const SHOW_DELAY_MS = 1800;                   // laisse vivre l'écran de résultat

// App.js enregistre l'affichage du sheet Android.
let _showPrompt = null;
export function setReviewPromptHandler(fn) { _showPrompt = typeof fn === 'function' ? fn : null; }

// Ouvre la fiche du store sur les avis. Renvoie true si un lien s'est ouvert.
export async function openStoreReview() {
  for (const url of STORE_URLS) {
    try {
      await Linking.openURL(url);
      writeFlag(RATED_KEY, '1');
      return true;
    } catch { /* lien refusé → suivant */ }
  }
  return false;
}

// À appeler sur un MOMENT POSITIF (quiz réussi, duel gagné). Au bout de quelques-uns :
// feuille native sur iOS, sheet maison → fiche du store sur Android.
export async function registerPositiveMoment({ scoreRatio = 1, minScoreRatio = DEFAULT_MIN_SCORE_RATIO } = {}) {
  try {
    if (!REVIEW_PROMPT_ENABLED || isWeb) return;
    if (!(scoreRatio >= minScoreRatio)) return; // jamais après un échec

    const positive = parseInt((await readFlag(POSITIVE_KEY)) || '0', 10) + 1;
    await writeFlag(POSITIVE_KEY, String(positive));
    if (positive < MIN_POSITIVE_MOMENTS) return;
    if (await readFlag(RATED_KEY)) return;
    const askedAt = parseInt((await readFlag(ASKED_AT_KEY)) || '0', 10);
    if (askedAt && Date.now() - askedAt < COOLDOWN_MS) return;

    let ask = _showPrompt;
    if (Platform.OS === 'ios') {
      const SR = nativeStoreReview();
      if (!SR || !(await SR.isAvailableAsync())) return;
      ask = () => SR.requestReview().catch(() => {});
    }
    if (!ask) return;
    // Daté AVANT d'afficher : fermer la demande vaut réponse, on ne harcèle pas.
    await writeFlag(ASKED_AT_KEY, String(Date.now()));
    setTimeout(ask, SHOW_DELAY_MS);
  } catch {
    /* silencieux : l'avis est un bonus, il ne doit jamais bloquer ni crasher */
  }
}
