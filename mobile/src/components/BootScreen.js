import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, useWindowDimensions } from 'react-native';
import AppLogo from './AppLogo';
import { useBreath } from './CatLoader';
import { hideFirstPage, revealFirstPage } from '../bootReveal';

// Ouverture de l'app : le chat respire au centre du bleu pendant le chargement, puis
// grandit jusqu'à remplir l'écran et s'efface sur la première page.
//  - busy : on charge encore
//  - zoom : false = simple fondu (l'onboarding a déjà sa propre intro du logo)
const REST = 112;
const BIG = 480; // image posée en grand puis réduite : elle reste nette une fois zoomée

export default function BootScreen({ busy, zoom = true }) {
  const { width, height } = useWindowDimensions();
  const [shown, setShown] = useState(true);
  const grow = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const since = useRef(Date.now());
  const breath = useBreath();

  useEffect(() => {
    if (busy) {
      hideFirstPage();
      since.current = Date.now();
      grow.setValue(0); fade.setValue(1);
      setShown(true);
      return undefined;
    }
    let anim;
    let alive = true;
    const leave = (big) => {
      if (!alive) return;
      anim = Animated.parallel([
        ...(big ? [Animated.timing(grow, { toValue: 1, duration: 850, easing: Easing.bezier(0.6, 0, 0.3, 1), useNativeDriver: true })] : []),
        Animated.timing(fade, { toValue: 0, delay: big ? 560 : 0, duration: big ? 480 : 320, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]);
      anim.start(({ finished }) => { if (finished && alive) setShown(false); });
      reveal = setTimeout(revealFirstPage, big ? 640 : 60);
    };
    let reveal;
    // Un chargement éclair ne doit pas faire sursauter : on laisse le chat se poser.
    const hold = setTimeout(async () => {
      let reduce = false;
      try { reduce = await AccessibilityInfo.isReduceMotionEnabled(); } catch { /* noop */ }
      leave(zoom && !reduce);
    }, Math.max(0, 450 - (Date.now() - since.current)));
    return () => {
      alive = false;
      clearTimeout(hold); clearTimeout(reveal); anim?.stop();
      revealFirstPage(); // jamais de page qui attend pour rien
    };
  }, [busy]);

  if (!shown) return null;
  const from = REST / BIG;
  const to = (Math.hypot(width, height) * 1.12) / BIG;
  return (
    <Animated.View pointerEvents={busy ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, { zIndex: 50, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#0d6efd', opacity: fade }]}>
      <Animated.View style={{ width: BIG, height: BIG, transform: [{ scale: grow.interpolate({ inputRange: [0, 1], outputRange: [from, to] }) }] }}>
        <Animated.View style={{ transform: [{ scale: breath }] }}><AppLogo size={BIG} /></Animated.View>
      </Animated.View>
    </Animated.View>
  );
}
