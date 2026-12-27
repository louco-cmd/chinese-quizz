import { useEffect, useRef, useState } from 'react';
import { PanResponder } from 'react-native';

// Parcourir un graphe au doigt → index du point touché (null quand on lâche).
// On lit la position ABSOLUE du doigt (pageX) moins celle du graphe à l'écran : ni
// `locationX` (relatif à la vue touchée) ni le cumul `dx`, peu fiables sur téléphone
// (le curseur filait vers la gauche). Même principe que WordCountSlider.
//   points  : données (changer de série relâche le curseur)
//   indexAt : (x dans le graphe, largeur) → index
export default function useScrub({ points, indexAt, onScrub }) {
  const [w, setW] = useState(0);
  const [idx, setIdx] = useState(null);
  const ref = useRef(null);
  const left = useRef(0);
  const live = useRef({});
  live.current = { w, n: points.length, indexAt, onScrub };
  const last = useRef(null);
  const down = useRef(false);

  const set = (i) => {
    if (i === last.current) return;
    last.current = i; setIdx(i); live.current.onScrub?.(i);
  };
  const pick = (pageX) => {
    const s = live.current;
    if (!s.w || !s.n) return;
    set(Math.max(0, Math.min(s.n - 1, s.indexAt(pageX - left.current, s.w))));
  };
  useEffect(() => { set(null); }, [points]);

  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > Math.abs(g.dy),
    // Glissement vertical → on rend la main au défilement de la page.
    onPanResponderTerminationRequest: (_, g) => Math.abs(g.dy) > Math.abs(g.dx),
    onShouldBlockNativeResponder: () => false,
    onPanResponderGrant: (e) => {
      const x = e.nativeEvent.pageX; // lu avant la mesure, qui peut répondre plus tard
      down.current = true;
      // Doigt déjà relevé quand la mesure arrive → ne pas laisser un point allumé.
      ref.current?.measureInWindow((vx) => { left.current = vx; if (down.current) pick(x); });
    },
    onPanResponderMove: (e) => pick(e.nativeEvent.pageX),
    onPanResponderRelease: () => { down.current = false; set(null); },
    onPanResponderTerminate: () => { down.current = false; set(null); },
  })).current;

  return { w, idx, bind: { ref, onLayout: (e) => setW(e.nativeEvent.layout.width), ...pan.panHandlers } };
}
