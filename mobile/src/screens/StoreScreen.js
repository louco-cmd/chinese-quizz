import { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable, TextInput, ScrollView, Animated, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import PackMarket from '../components/PackMarket';
import { useT } from '../i18n';
import { Chip } from '../ui';
import { COLORS } from '../theme';
import { fxTap } from '../onboardingFx';

// JiaStore : barre recherche/tri en haut + marketplace de packs (PackMarket).
// Bouton "Sell a pack" en FAB sticky (bas-droite).
// `navOverlaps` : true si la nav bar est en position absolute et recouvre le
// contenu (côté étudiant) → le FAB doit la franchir. False si la nav est un frère
// flex sous le contenu (côté prof) → le FAB n'a besoin que d'un petit écart.
export default function StoreScreen({ onBack, onCreate, canCreate = true, onStartQuiz, onEditPack, onUpgrade, navOverlaps = true, initialSort, onSortConsumed, onBalance }) {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState(initialSort || 'featured');
  // Le bouton « vendre » s'efface quand on descend, pour ne pas cacher les packs.
  const fab = useRef(new Animated.Value(0)).current;
  const hideFab = (hide) => Animated.spring(fab, { toValue: hide ? 1 : 0, friction: 9, tension: 80, useNativeDriver: true }).start();
  const [mineOnly, setMineOnly] = useState(false); // filtre « My packs » (créés ou possédés)
  // Tri imposé à l'ouverture (ex. notif « nouveau pack » → tri `recent`). On
  // l'applique même si l'écran est déjà monté, puis on le « consomme » (App le
  // remet à null) pour ne pas re-forcer le tri quand l'utilisateur en change.
  useEffect(() => {
    if (initialSort) { setSort(initialSort); onSortConsumed?.(); }
  }, [initialSort]); // eslint-disable-line react-hooks/exhaustive-deps
  // Même largeur de colonne que la grille (PackMarket) → en-tête + FAB centrés
  // sur le contenu au lieu de s'étirer à toute la fenêtre en desktop.
  const contentMaxWidth = width >= 992 ? 980 : 720;

  // Écart du FAB « Sell a pack » : toujours 16px AU-DESSUS de la nav bar, quel
  // que soit le contexte. Étudiant : la nav (absolute) recouvre le contenu → on
  // ajoute sa hauteur = 8 (paddingTop) + 52 (items) + bottomPad. Prof : la nav est
  // sous le contenu → 16 suffit.
  const FAB_GAP = 16;
  const studentNavHeight = 8 + 52 + (insets.bottom > 0 ? insets.bottom + 6 : 12);
  const fabBottom = navOverlaps ? studentNavHeight + FAB_GAP : FAB_GAP;

  const SORTS = [
    { value: 'featured', label: t('st_sort_featured') },
    { value: 'recent', label: t('st_sort_recent') },
    { value: 'popular', label: t('st_sort_popular') },
    { value: 'price_asc', label: t('st_sort_price_asc') },
    { value: 'price_desc', label: t('st_sort_price_desc') },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: '#f8f9fa' }}>
      {/* ── Barre filtre + recherche (centrée sur la colonne de contenu) ── */}
      <View style={{ width: '100%', maxWidth: contentMaxWidth, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 }}>
        {onBack ? (
          <Pressable onPress={onBack} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 10 }}>
            <Ionicons name="chevron-back" size={20} color={COLORS.jiayou} />
            <Text style={{ color: COLORS.jiayou, fontWeight: '600' }}>{t('common_back')}</Text>
          </Pressable>
        ) : null}

        {/* Recherche */}
        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 999, borderWidth: 1, borderColor: COLORS.line, paddingHorizontal: 14 }}>
          <Ionicons name="search" size={18} color={COLORS.mutedLight} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t('st_search')}
            placeholderTextColor={COLORS.mutedLight}
            autoCapitalize="none"
            style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 8, fontSize: 15, color: COLORS.ink }}
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={COLORS.mutedLight} />
            </Pressable>
          ) : null}
        </View>

        {/* Filtres (un seul sélectionné) : « My packs » puis les tris */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 8, paddingTop: 10, paddingRight: 8, alignItems: 'center' }}
        >
          <Chip variant="solid" label={t('st_my_packs')} selected={mineOnly} onPress={() => { fxTap(); hideFab(false); setMineOnly(true); }} />
          {SORTS.map((s) => (
            <Chip key={s.value} variant="solid" label={s.label} selected={!mineOnly && sort === s.value} onPress={() => { fxTap(); hideFab(false); setMineOnly(false); setSort(s.value); }} />
          ))}
        </ScrollView>
      </View>

      {/* ── Grille de packs ── */}
      <PackMarket
        search={search}
        sort={sort}
        mineOnly={mineOnly}
        onStartQuiz={onStartQuiz}
        onEditPack={onEditPack}
        onUpgrade={onUpgrade}
        onBalance={onBalance}
        onScrollDirection={hideFab}
        extraBottomPad={72}
      />

      {/* ── FAB "Sell a pack" sticky : aligné sur le BORD DROIT de la colonne de
          contenu (pas le bord de la fenêtre) via une bande centrée max-width.
          Si le profil n'a pas le chinois (ni direction ni interface), la création
          est encore en chantier → on masque le FAB et on affiche un bandeau info. ── */}
      {onCreate && canCreate ? (
        <Animated.View
          pointerEvents="box-none"
          style={{ position: 'absolute', left: 0, right: 0, bottom: fabBottom, alignItems: 'center', transform: [{ translateY: fab.interpolate({ inputRange: [0, 1], outputRange: [0, fabBottom + 80] }) }] }}
        >
          <View
            pointerEvents="box-none"
            style={{ width: '100%', maxWidth: contentMaxWidth, paddingHorizontal: 16, alignItems: 'flex-end' }}
          >
            <Pressable
              onPress={onCreate}
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 6,
                backgroundColor: COLORS.jiayou, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 14,
                shadowColor: '#000', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.28, shadowRadius: 12, elevation: 8,
              }}
            >
              <Ionicons name="add" size={20} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>{t('st_sell_pack')}</Text>
            </Pressable>
          </View>
        </Animated.View>
      ) : onCreate && !canCreate ? (
        <View
          pointerEvents="box-none"
          style={{ position: 'absolute', left: 0, right: 0, bottom: fabBottom, alignItems: 'center' }}
        >
          <View style={{ width: '100%', maxWidth: contentMaxWidth, paddingHorizontal: 16 }}>
            <View
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 8,
                backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: COLORS.line,
                paddingHorizontal: 14, paddingVertical: 12,
                shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.12, shadowRadius: 10, elevation: 5,
              }}
            >
              <Ionicons name="construct-outline" size={18} color={COLORS.muted} />
              <Text style={{ flex: 1, color: COLORS.muted, fontWeight: '600', fontSize: 13, lineHeight: 18 }}>
                {t('st_create_locked')}
              </Text>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}
