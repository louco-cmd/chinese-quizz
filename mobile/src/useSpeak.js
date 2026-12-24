import { useCallback, useEffect, useRef, useState } from 'react';
import { speak, stop } from './tts';

// Lecture vocale avec témoin : `speaking` = clé du bouton en cours. Ré-appuyer sur le même
// bouton en moins de 4 s relit plus lentement, pour distinguer les sons.
export default function useSpeak() {
  const [speaking, setSpeaking] = useState(null);
  const last = useRef({ key: null, text: null, at: 0 });
  useEffect(() => () => { stop(); }, []);
  const play = useCallback((text, lang, key) => {
    if (!text) return;
    const now = Date.now();
    const p = last.current;
    const again = p.key === key && p.text === text && now - p.at < 4000;
    last.current = { key, text, at: now };
    setSpeaking(key);
    const clear = () => setSpeaking((k) => (k === key ? null : k));
    speak(text, lang, { rate: again ? 0.5 : 1, onDone: clear, onError: clear })?.catch?.(clear);
  }, []);
  return { speaking, play };
}
