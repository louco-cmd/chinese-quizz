import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { bounded } from './api';

// Dernier profil connu : l'app s'ouvre tout de suite, même sans réseau, puis se met à jour.
// Lié au token (k) : le profil d'un autre compte n'est jamais réutilisé.
const KEY = 'jiayou_profile';
// SecureStore est prévu pour de petites valeurs (~2 Ko) : seulement ce qui sert à l'ouverture.
const FIELDS = ['id', 'name', 'role', 'balance', 'plan', 'isPremium', 'onboarding_done', 'has_seen_tutorial', 'emailVerified',
  'interface_lang', 'learning_lang', 'native_lang', 'country', 'tagline', 'avatar_icon', 'avatar_color'];
const web = Platform.OS === 'web';
const keyOf = (token) => String(token).slice(-16);

export async function readProfile(token) {
  try {
    const raw = web ? localStorage.getItem(KEY) : await bounded(SecureStore.getItemAsync(KEY));
    const v = raw ? JSON.parse(raw) : null;
    return v && v.k === keyOf(token) && v.p?.id ? v.p : null;
  } catch { return null; }
}

export async function saveProfile(token, profile) {
  try {
    const p = Object.fromEntries(FIELDS.filter((f) => profile[f] != null).map((f) => [f, profile[f]]));
    const raw = JSON.stringify({ k: keyOf(token), p });
    if (web) localStorage.setItem(KEY, raw); else await SecureStore.setItemAsync(KEY, raw);
  } catch { /* simple confort : sans cache, l'app charge comme avant */ }
}

export async function clearProfile() {
  try { if (web) localStorage.removeItem(KEY); else await SecureStore.deleteItemAsync(KEY); } catch { /* noop */ }
}
