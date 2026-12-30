import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';
import { onReveal } from '../bootReveal';

// Entrée douce de l'accueil, jouée UNE fois par ouverture de l'app (pas à chaque retour
// sur l'onglet) : titre, accroche puis barre montent légèrement en fondu, l'un après
// l'autre. Aucun rebond.
const played = {};
const EASE = Easing.out(Easing.cubic);

function useIntroOnce(key, enabled = true) {
  const [play] = useState(() => enabled && !played[key]);
  return play;
}

export function useHomeIntro(enabled) {
  const play = useIntroOnce('home', enabled);
  const steps = useRef(null);
  if (!steps.current) steps.current = [0, 1, 2].map(() => new Animated.Value(play ? 0 : 1));
  const [done, setDone] = useState(!play);
  useEffect(() => {
    if (!play) return undefined;
    let anim;
    const off = onReveal(async () => {
      played.home = true;
      let reduce = false;
      try { reduce = await AccessibilityInfo.isReduceMotionEnabled(); } catch { /* noop */ }
      if (reduce) { steps.current.forEach((v) => v.setValue(1)); setDone(true); return; }
      anim = Animated.stagger(130, steps.current.map((v) => Animated.timing(v, { toValue: 1, duration: 750, easing: EASE, useNativeDriver: true })));
      anim.start(({ finished }) => { if (finished) setDone(true); });
    });
    return () => { off(); anim?.stop(); };
  }, []);
  const [title, line, bar] = steps.current;
  return { done, title, line, bar };
}

// Style d'un élément qui monte de quelques points en apparaissant.
export const softRise = (v, from = 18) => ({
  opacity: v,
  transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }],
});

// Le chat de la barre d'onglets apparaît en fondu, en dernier (première fois seulement).
export function FadeInOnce({ children }) {
  const play = useIntroOnce('cat');
  const v = useRef(new Animated.Value(play ? 0 : 1)).current;
  useEffect(() => {
    if (!play) return undefined;
    let anim;
    const off = onReveal(() => {
      played.cat = true;
      anim = Animated.timing(v, { toValue: 1, delay: 450, duration: 700, easing: EASE, useNativeDriver: true });
      anim.start();
    });
    return () => { off(); anim?.stop(); };
  }, []);
  return <Animated.View style={{ opacity: v }}>{children}</Animated.View>;
}
