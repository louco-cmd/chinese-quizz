// Reconnaissance vocale du téléphone (Apple / Google) : gratuite, rien ne passe par notre
// serveur. Le module natif n'existe qu'à partir du build qui l'embarque : require paresseux
// et protégé → sur un ancien binaire (OTA), voiceAvailable() répond simplement non.
let mod;
function engine() {
  if (mod !== undefined) return mod;
  try { mod = require('expo').requireOptionalNativeModule('ExpoSpeechRecognition'); } catch { mod = null; }
  return mod;
}
export function voiceAvailable() {
  try { return !!engine()?.isRecognitionAvailable(); } catch { return false; } // ex. Android sans services Google
}

// La demande d'autorisation interrompt le doigt posé : elle se fait avant d'écouter.
export async function micAccess() {
  try {
    const now = await engine().getPermissionsAsync(); if (now.granted) return 'granted';
    return (await engine().requestPermissionsAsync()).granted ? 'asked' : 'denied';
  } catch { return 'denied'; }
}

export function listen({ lang, onText, onVolume, onEnd }) {
  const m = engine(); let text = ''; let others = []; let error = null; let over = false; let subs = [];
  const finish = () => { if (over) return; over = true; subs.forEach((s) => s.remove()); onEnd({ text, others, error: text ? null : error || 'nothing' }); };
  subs = [
    m.addListener('result', (e) => {
      const said = (e.results || []).map((r) => (r.transcript || '').trim()).filter(Boolean);
      if (!said.length) return; // iOS termine parfois par un résultat vide
      [text, ...others] = said; onText(text);
    }),
    m.addListener('volumechange', (e) => onVolume?.(Math.max(0, Math.min(1, e.value / 8)))), // -2 → 10
    m.addListener('error', (e) => { error = /not-allowed/.test(e.error) ? 'denied' : /no-speech|speech-timeout/.test(e.error) ? 'nothing' : 'failed'; }),
    m.addListener('nomatch', () => { error = 'nothing'; }),
    m.addListener('end', finish),
  ];
  try {
    m.start({
      lang, interimResults: true, maxAlternatives: 5, continuous: false, iosTaskHint: 'search',
      volumeChangeEventOptions: { enabled: true, intervalMillis: 120 },
      androidIntentOptions: { EXTRA_MASK_OFFENSIVE_WORDS: false },
    });
  } catch { error = 'failed'; finish(); }
  return {
    stop: () => { try { m.stop(); } catch { finish(); } },
    abort: () => { if (over) return; over = true; subs.forEach((s) => s.remove()); try { m.abort(); } catch { /* déjà fini */ } },
  };
}
