import { useEffect, useRef } from 'react';
import { View, Text, Pressable, Animated, Easing, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import { useT } from '../i18n';
import NavBarLottie from './NavBarLottie';
import { FadeInOnce } from './HomeIntro';
import { catMood } from './catMood';

// Ordre identique à l'EJS ; libellés via i18n (tkey).
const TABS = [
  { key: 'store',      tkey: 'nav_store',      lib: Ionicons,               icon: 'storefront' },
  { key: 'collection', tkey: 'nav_collection', lib: MaterialCommunityIcons, icon: 'notebook' },
  { key: 'add',        tkey: 'nav_add',        lib: Ionicons,               icon: 'search' },
  { key: 'quiz',       tkey: 'nav_quiz',       lib: MaterialCommunityIcons, icon: 'pencil-box' },
  { key: 'duels',      tkey: 'nav_duels',      lib: Ionicons,               icon: 'game-controller' },
];

const ACTIVE = COLORS.jiayou;     // #0d6efd
const INACTIVE = COLORS.muted;    // #6c757d

// Barre d'onglets classique : aplat blanc PLEINE LARGEUR collé en bas, avec un
// simple filet de séparation en haut. Sur les écrans à safe-area (indicateur home,
// coins très arrondis) on ajoute un peu de respiration au-dessus de l'indicateur.
// Un mot vient d'atterrir : l'icône rebondit et un « +1 » s'envole.
function Landing({ tick, children }) {
  const hop = useRef(new Animated.Value(0)).current;
  const plus = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!tick) return;
    hop.setValue(1);
    Animated.spring(hop, { toValue: 0, friction: 3.5, tension: 130, useNativeDriver: true }).start();
    plus.setValue(0);
    Animated.timing(plus, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [tick]);
  return (
    <View>
      <Animated.View style={{ transform: [{ scale: hop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] }) }] }}>{children}</Animated.View>
      {tick ? (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: -14, right: -14, top: -14, alignItems: 'center', opacity: plus.interpolate({ inputRange: [0, 0.1, 0.65, 1], outputRange: [0, 1, 1, 0] }), transform: [{ translateY: plus.interpolate({ inputRange: [0, 1], outputRange: [4, -26] }) }] }}>
          <Text style={{ fontSize: 13, fontWeight: '800', color: '#fff', backgroundColor: COLORS.success, borderRadius: 10, overflow: 'hidden', paddingHorizontal: 7, paddingVertical: 2 }}>+1</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

// `captured` : compteur, augmente à chaque mot capturé depuis l'accueil.
export default function TabBar({ active, onChange, showChar = false, captured = 0 }) {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const maxWidth = width >= 992 ? 560 : undefined;
  const bottomPad = insets.bottom > 0 ? insets.bottom + 6 : 12;

  return (
    <View
      style={{
        position: 'absolute', left: 0, right: 0, bottom: 0,
        backgroundColor: '#fff',
        borderTopWidth: 1, borderTopColor: '#ececf0',
        paddingTop: 8, paddingBottom: bottomPad,
      }}
    >
      {/* Perso animé « posé » sur la barre (décoratif, pointerEvents none). */}
      {showChar ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: bottomPad - 6, alignItems: 'center' }}>
          <FadeInOnce>
            {/* Il se redresse quand il écoute (cf. VoiceCat), pattes toujours sur la barre. */}
            <Animated.View style={{ transform: [{ translateY: catMood.interpolate({ inputRange: [0, 1], outputRange: [0, -9] }) }, { scale: catMood.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) }] }}>
              <NavBarLottie size={220} />
            </Animated.View>
          </FadeInOnce>
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', alignSelf: 'center', width: '100%', maxWidth, paddingHorizontal: 6 }}>
        {TABS.map((tab) => {
          const on = active === tab.key;
          const Icon = tab.lib;

          // Onglet "Add Word" : glyphe 加 + libellé "Jiayou", même format que les autres.
          if (tab.key === 'add') {
            return (
              <Pressable
                key={tab.key}
                onPress={() => onChange(tab.key)}
                style={{ flex: 1, height: 52, alignItems: 'center', justifyContent: 'center', gap: 3 }}
              >
                <Text style={{ fontSize: 23, fontWeight: '800', lineHeight: 25, color: on ? ACTIVE : INACTIVE }}>加</Text>
                <Text style={{ fontSize: 10.5, fontWeight: on ? '700' : '500', color: on ? ACTIVE : INACTIVE }}>Jiayou</Text>
              </Pressable>
            );
          }

          return (
            <Pressable
              key={tab.key}
              onPress={() => onChange(tab.key)}
              style={{ flex: 1, height: 52, alignItems: 'center', justifyContent: 'center', gap: 3 }}
            >
              {tab.key === 'collection'
                ? <Landing tick={captured}><Icon name={tab.icon} size={22} color={on ? ACTIVE : INACTIVE} /></Landing>
                : <Icon name={tab.icon} size={22} color={on ? ACTIVE : INACTIVE} />}
              <Text style={{ fontSize: 10.5, fontWeight: on ? '700' : '500', color: on ? ACTIVE : INACTIVE }}>
                {t(tab.tkey)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
