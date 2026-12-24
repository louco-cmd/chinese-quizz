import { useEffect, useRef } from 'react';
import { View, Text, Image, Animated, Easing } from 'react-native';
import { measureNode } from '../measureNode';

// Intro de l'onboarding : fond bleu = couleur du logo (cercle camouflé) → un trait blanc
// fait le tour COMPLET du contour → le logo glisse jusqu'au logo de la page pendant que
// le bleu se dissout.
//  - targetRef : le logo de la page (cible de l'atterrissage)
//  - progress  : Animated.Value 0→1 fournie par l'écran (apparition des champs)
//  - onDone    : l'écran retire l'intro et affiche son propre logo, au même endroit
const BLUE = '#0b6ffd';
const D = 158;
const R = D / 2;
const LOGO = 150;
const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 };

// Une moitié du cercle. La fenêtre (overflow hidden) est indispensable : sans elle, le
// cache repasse sur l'autre moitié en tournant et efface le trait déjà tracé.
// Le bloc qui tourne fait la taille du cercle → il pivote autour du centre du cercle.
function HalfCover({ right, rotate, opacity }) {
  return (
    <View style={{ position: 'absolute', left: right ? R : 0, top: 0, width: R, height: D, overflow: 'hidden' }}>
      <Animated.View style={{ position: 'absolute', left: right ? -R : 0, top: 0, width: D, height: D, opacity, transform: [{ rotate }] }}>
        <View style={{ position: 'absolute', left: right ? R : 0, top: 0, width: R, height: D, backgroundColor: BLUE }} />
      </Animated.View>
    </View>
  );
}

export default function LogoIntro({ targetRef, progress, label, sublabel, onDone }) {
  const rootRef = useRef(null);
  const draw = useRef(new Animated.Value(0)).current;
  const x = useRef(new Animated.Value(0)).current;
  const y = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let alive = true;
    let running = Animated.sequence([
      Animated.delay(400),
      Animated.timing(draw, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.delay(sublabel ? 800 : 120), // le temps de lire
    ]);
    running.start(async ({ finished }) => {
      if (!finished || !alive) return;
      // Mesuré ici (et non au montage) : l'animation d'entrée de la page est terminée.
      // Racine et cible dans le même repère → pas de décalage lié à la barre de statut.
      const [root, target] = await Promise.all([measureNode(rootRef.current), measureNode(targetRef.current)]);
      if (!alive) return;
      const ok = root && target;
      const to = {
        x: ok ? target.x + target.w / 2 - (root.x + root.w / 2) : 0,
        y: ok ? target.y + target.h / 2 - (root.y + root.h / 2) : -220,
        s: ok ? target.w / LOGO : 0.48,
      };
      // Un seul mouvement continu, freiné en douceur ; le fondu démarre pendant le trajet.
      const glide = { duration: 900, easing: Easing.bezier(0.6, 0, 0.15, 1), useNativeDriver: true };
      running = Animated.parallel([
        Animated.timing(x, { toValue: to.x, ...glide }),
        Animated.timing(y, { toValue: to.y, ...glide }),
        Animated.timing(scale, { toValue: to.s, ...glide }),
        Animated.timing(progress, { toValue: 1, delay: 200, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]);
      running.start(({ finished: f }) => { if (f && alive) onDone(); });
    });
    return () => { alive = false; running.stop(); };
  }, []);

  const coverOpacity = draw.interpolate({ inputRange: [0, 0.999, 1], outputRange: [1, 1, 0] });
  const fadeOut = (end) => progress.interpolate({ inputRange: [0, end], outputRange: [1, 0], extrapolate: 'clamp' });

  return (
    <View ref={rootRef} collapsable={false} style={[fill, { zIndex: 100, alignItems: 'center', justifyContent: 'center' }]}>
      <Animated.View style={[fill, { backgroundColor: BLUE, opacity: fadeOut(1) }]} />
      <Animated.View style={{ width: D, height: D, alignItems: 'center', justifyContent: 'center', transform: [{ translateX: x }, { translateY: y }, { scale }] }}>
        <Animated.View style={{ position: 'absolute', left: 1, top: 1, width: D - 2, height: D - 2, borderRadius: R - 1, borderWidth: 5, borderColor: '#fff', opacity: fadeOut(1) }} />
        <HalfCover right opacity={coverOpacity} rotate={draw.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '180deg', '180deg'] })} />
        <HalfCover opacity={coverOpacity} rotate={draw.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '0deg', '180deg'] })} />
        <Image source={require('../../assets/logo-jiayou.png')} resizeMode="contain" style={{ width: LOGO, height: LOGO }} />
      </Animated.View>
      <Animated.View style={{ position: 'absolute', top: '62%', left: 24, right: 24, alignItems: 'center', opacity: Animated.multiply(draw.interpolate({ inputRange: [0, 0.6], outputRange: [0, 1], extrapolate: 'clamp' }), fadeOut(0.4)) }}>
        <Text style={{ color: '#fff', fontSize: 24, fontWeight: '800', letterSpacing: 0.3, textAlign: 'center' }}>{label}</Text>
        {sublabel ? <Text style={{ color: 'rgba(255,255,255,0.88)', fontSize: 17, fontWeight: '600', marginTop: 8, textAlign: 'center' }}>{sublabel}</Text> : null}
      </Animated.View>
    </View>
  );
}
