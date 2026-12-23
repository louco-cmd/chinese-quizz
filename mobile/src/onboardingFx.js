// Effets juteux de l'onboarding : haptique + son de succès. TOUT est gardé — si le
// module natif manque (vieux binaire sans expo-haptics/expo-audio), on dégrade en
// silence sans jamais crasher (cf. mémoire « ota-native-module-crash »).
let _Haptics = null;
try { _Haptics = require('expo-haptics'); } catch { _Haptics = null; }
let _Audio = null;
try { _Audio = require('expo-audio'); } catch { _Audio = null; }

let _successPlayer = null;
function successPlayer() {
  if (!_Audio) return null;
  if (_successPlayer) return _successPlayer;
  try {
    try { _Audio.setAudioModeAsync({ playsInSilentMode: true }); } catch { /* noop */ }
    _successPlayer = _Audio.createAudioPlayer(require('../assets/sfx/success.wav'));
  } catch { _successPlayer = null; }
  return _successPlayer;
}

// Petit retour tactile léger (changement d'étape, tap de progression).
export function fxTap() {
  try { _Haptics?.selectionAsync?.(); } catch { /* noop */ }
}

// Impact doux (bouton d'action principal).
export function fxImpact() {
  try { _Haptics?.impactAsync?.(_Haptics.ImpactFeedbackStyle.Medium); } catch { /* noop */ }
}

// Moment de récompense : vibration « succès » + petit son. Capture d'un mot, fin
// de quiz, célébration finale.
export function fxSuccess() {
  try { _Haptics?.notificationAsync?.(_Haptics.NotificationFeedbackType.Success); } catch { /* noop */ }
  try {
    const p = successPlayer();
    if (p) { try { p.seekTo(0); } catch { /* noop */ } p.play(); }
  } catch { /* noop */ }
}
