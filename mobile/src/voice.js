// Reconnaissance vocale — version WEB (Chrome, Edge, Safari). Même interface que voice.native.js.
//   voiceAvailable() · micAccess() → 'granted' | 'asked' (vient d'être accordé) | 'denied'
//   listen({ lang, onText, onVolume, onEnd }) → { stop() : termine et rend le texte, abort() : oublie tout }
//   onEnd({ text, others, error }) : appelé une seule fois. error : 'denied' | 'nothing' | 'failed' | null
const Engine = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
export const voiceAvailable = () => !!Engine;

export const micAccess = async () => 'granted'; // le navigateur demande lui-même au démarrage

export function listen({ lang, onText, onEnd }) {
  const r = new Engine(); let text = ''; let others = []; let error = null; let over = false;
  const finish = () => { if (over) return; over = true; onEnd({ text, others, error: text ? null : error || 'nothing' }); };
  r.lang = lang; r.interimResults = true; r.maxAlternatives = 5; r.continuous = false;
  r.onresult = (e) => {
    text = Array.from(e.results).map((x) => x[0].transcript).join('').trim();
    const last = e.results[e.results.length - 1];
    others = e.results.length === 1 ? Array.from(last).slice(1).map((x) => x.transcript.trim()) : [];
    if (!over) onText(text);
  };
  r.onerror = (e) => { error = /not-allowed|service-not-allowed/.test(e.error) ? 'denied' : e.error === 'no-speech' ? 'nothing' : 'failed'; };
  r.onend = finish;
  r.start();
  return { stop: () => { try { r.stop(); } catch { finish(); } }, abort: () => { over = true; try { r.abort(); } catch { /* déjà fini */ } } };
}
