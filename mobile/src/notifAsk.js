import { Linking, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { pushState, registerForPush } from './push';
import { savePushToken } from './api';

// Quand proposer d'activer les notifications. La demande du téléphone ne s'affiche qu'une
// ou deux fois dans la vie de l'app : on ne la déclenche donc JAMAIS sans que la personne
// ait d'abord dit oui à notre propre carte (NotifAsk). Chaque « plus tard » espace la
// suivante ; le compteur est commun à tous les endroits (quiz, duel, ouverture).
const DAY = 24 * 60 * 60 * 1000;
const WAIT = [0, 3, 7, 14, 30]; // jours avant la 1re, 2e, 3e, 4e demande, puis tous les 30
const KEY = 'jiayou_notif_ask'; // { n, at, since }

async function load() {
  try {
    const raw = Platform.OS === 'web' ? localStorage.getItem(KEY) : await SecureStore.getItemAsync(KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* illisible → on repart de zéro */ }
  const fresh = { n: 0, at: 0, since: Date.now() };
  await store(fresh);
  return fresh;
}
async function store(v) {
  try {
    if (Platform.OS === 'web') localStorage.setItem(KEY, JSON.stringify(v));
    else await SecureStore.setItemAsync(KEY, JSON.stringify(v));
  } catch { /* noop */ }
}

// État à afficher : 'askable' | 'blocked' (refusé : passer par les réglages du téléphone),
// ou null s'il ne faut rien montrer. `minAge` : jours depuis la première ouverture.
export async function askState({ minAge = 0 } = {}) {
  const state = await pushState();
  if (state !== 'askable' && state !== 'blocked') return null;
  const s = await load();
  if (Date.now() - s.since < minAge * DAY) return null;
  return Date.now() - s.at >= WAIT[Math.min(s.n, WAIT.length - 1)] * DAY ? state : null;
}

// À appeler quand la personne a répondu « plus tard » (ou refusé la demande du téléphone).
export async function snooze() {
  const s = await load();
  await store({ ...s, n: s.n + 1, at: Date.now() });
}

// Oui → demande du téléphone, puis enregistrement. 'on' | 'off' | 'settings'.
export async function enablePush() {
  if ((await pushState()) === 'blocked') { Linking.openSettings().catch(() => {}); return 'settings'; }
  const token = await registerForPush({ ask: true });
  if (!token) return 'off';
  await savePushToken(token).catch(() => {});
  return 'on';
}
