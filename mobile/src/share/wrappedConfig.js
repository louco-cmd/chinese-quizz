// ─────────────────────────────────────────────────────────────────────────────
//  Feature flags "Jiayou Wrap Up" (récap annuel partageable). MODIFIABLES EN OTA
//  — aucun rebuild requis (la capture native view-shot est déjà embarquée).
//
//   • WRAPPED_ENABLED        : master. Entrée permanente dans le Profil + partage.
//   • WRAPPED_BANNER_ENABLED : bannière saisonnière en haut du Home. Mets à false
//                              (par OTA) quand la période fin d'année est passée.
// ─────────────────────────────────────────────────────────────────────────────
export const WRAPPED_ENABLED = true;
export const WRAPPED_BANNER_ENABLED = false;

// La bannière Home s'affiche-t-elle ? (master + flag bannière)
export function wrappedBannerVisible() {
  return WRAPPED_ENABLED && WRAPPED_BANNER_ENABLED;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Mémo "l'utilisateur a déjà partagé sa story Wrap Up (pour l'année N)".
//  Stockage local OTA-safe : SecureStore en natif, localStorage sur web (même
//  pattern que le token / reviewPrompt). Sert à rétrograder l'entrée Wrap Up en
//  bloc secondaire une fois la story partagée.
// ─────────────────────────────────────────────────────────────────────────────
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const isWeb = Platform.OS === 'web';
const sharedKey = (year) => `jiayou_wrapped_shared_${year}`;

export async function hasSharedWrapped(year) {
  const k = sharedKey(year);
  try {
    if (isWeb) return typeof localStorage !== 'undefined' && localStorage.getItem(k) === '1';
    return (await SecureStore.getItemAsync(k)) === '1';
  } catch { return false; }
}

export async function markWrappedShared(year) {
  const k = sharedKey(year);
  try {
    if (isWeb) { if (typeof localStorage !== 'undefined') localStorage.setItem(k, '1'); return; }
    await SecureStore.setItemAsync(k, '1');
  } catch { /* noop */ }
}
