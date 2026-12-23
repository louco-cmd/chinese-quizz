import { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import Feet from './Feet';

// Gerbe de pièces : elles jaillissent de `from`, puis filent une à une vers `to`.
// onLand(i) à chaque arrivée, onDone après la dernière. 100% Animated → OTA-safe.
const SPREAD = [[0, -34], [-46, -14], [44, -20], [-28, 30], [34, 28], [2, 44]];
const SIZE = 40;

export default function CoinBurst({ from, to, onLand, onDone }) {
  const coins = useRef(SPREAD.map(() => ({ out: new Animated.Value(0), fly: new Animated.Value(0) }))).current;
  const cb = useRef({ onLand, onDone });
  cb.current = { onLand, onDone };
  useEffect(() => {
    const anims = coins.map((c, i) => Animated.sequence([
      Animated.timing(c.out, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.delay(i * 70),
      Animated.timing(c.fly, { toValue: 1, duration: 460, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
    ]));
    anims.forEach((a, i) => a.start(({ finished }) => {
      if (!finished) return;
      cb.current.onLand?.(i);
      if (i === anims.length - 1) cb.current.onDone?.();
    }));
    return () => anims.forEach((a) => a.stop());
  }, []);
  return coins.map((c, i) => {
    const [dx, dy] = SPREAD[i];
    const sx = from.x - SIZE / 2; const sy = from.y - SIZE / 2;
    const axis = (start, d, end) => Animated.add(
      c.out.interpolate({ inputRange: [0, 1], outputRange: [start, start + d] }),
      c.fly.interpolate({ inputRange: [0, 1], outputRange: [0, end - SIZE / 2 - start - d] }),
    );
    return (
      <Animated.View
        key={i}
        pointerEvents="none"
        style={{
          position: 'absolute', left: 0, top: 0, zIndex: 60,
          opacity: c.fly.interpolate({ inputRange: [0, 0.9, 1], outputRange: [1, 1, 0] }),
          transform: [
            { translateX: axis(sx, dx, to.x) },
            { translateY: axis(sy, dy, to.y) },
            { scale: c.fly.interpolate({ inputRange: [0, 1], outputRange: [1, 0.4] }) },
          ],
        }}
      >
        <Feet size={SIZE} />
      </Animated.View>
    );
  });
}
