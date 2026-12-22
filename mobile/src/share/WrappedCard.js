import { forwardRef } from 'react';
import { View, Text, Image, StyleSheet, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS } from '../theme';
import ContributionsHeatmap from '../components/account/ContributionsHeatmap';

const LOGO = require('../../assets/icon.png');
const CAT = require('../../assets/wrapped-cat.png');

// ─────────────────────────────────────────────────────────────────────────────
//  Carte "Jiayou Wrap Up" — récap annuel capturé en PNG (story, 9:16). Fidèle au
//  Figma 181:1501. Dimensions dérivées d'une maquette 1080×1920 via s = W/1080,
//  donc nette à n'importe quelle largeur de rendu.
// ─────────────────────────────────────────────────────────────────────────────

// Palette heatmap (bleu sur fond clair) — mêmes 5 niveaux que la page Account.
const HEAT = ['#e7effc', '#bfd7fa', '#8cbaff', '#4b8ef1', '#197bf3'];

// Texte à contour blanc (RN n'a pas de text-stroke) : 8 copies blanches décalées
// derrière le texte coloré.
function OutlinedText({ text, style, color, stroke, strokeColor = '#ffffff' }) {
  const r = stroke;
  const offs = [[-r, -r], [0, -r], [r, -r], [-r, 0], [r, 0], [-r, r], [0, r], [r, r]];
  return (
    <View style={{ alignSelf: 'center' }}>
      {offs.map(([x, y], i) => (
        <Text key={i} numberOfLines={1} style={[style, { position: 'absolute', left: x, top: y, color: strokeColor }]}>{text}</Text>
      ))}
      <Text numberOfLines={1} style={[style, { color }]}>{text}</Text>
    </View>
  );
}

function Stat({ s, icon, value, label }) {
  return (
    <View style={{
      flex: 1, height: 250 * s, backgroundColor: '#fff',
      borderWidth: 2 * s, borderColor: '#e8f0ff', borderRadius: 30 * s,
      paddingTop: 36 * s, paddingLeft: 32 * s, overflow: 'hidden',
    }}>
      <Text style={{ fontSize: 50 * s, lineHeight: 58 * s }}>{icon}</Text>
      <Text style={{ fontSize: 79 * s, lineHeight: 94 * s, fontWeight: '900', letterSpacing: -2 * s, color: '#142147' }}>
        {value}
      </Text>
      <Text style={{ fontSize: 31 * s, lineHeight: 40 * s, fontWeight: '600', color: '#6d7da0' }}>{label}</Text>
    </View>
  );
}

const WrappedCard = forwardRef(function WrappedCard(
  { size = 320, year = new Date().getFullYear(), name = '', langLabel = '', daysActive = 0,
    quizzes = 0, wordsMastered = 0, duelsWon = 0, days = [], scriptFont, t },
  ref,
) {
  const tr = t || ((k) => k);
  const W = size;
  const H = Math.round((size * 16) / 9);
  const s = W / 1080;

  const padSide = 86 * s;
  const panelInnerW = W - 2 * padSide;

  const heatTitle = tr('wr_heatmap_title')
    .replace('{year}', String(year)).replace('{lang}', langLabel || '').replace(/\s+/g, ' ').trim();

  return (
    <View
      ref={ref}
      collapsable={false}
      style={{
        width: W, height: H, backgroundColor: '#ffffff',
        overflow: 'hidden', paddingTop: 80 * s, paddingHorizontal: padSide,
        alignItems: 'center',
      }}
    >
      {/* Fond : dégradé diagonal bleu (haut-gauche) → orange (bas-droite) */}
      <LinearGradient
        colors={['rgba(45,118,240,0.16)', 'rgba(255,255,255,0)', 'rgba(245,158,56,0.22)']}
        locations={[0, 0.5, 1]}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      {/* Nom */}
      {name ? (
        <Text numberOfLines={1} style={{ fontSize: 56 * s, fontWeight: '900', letterSpacing: 8 * s, color: '#2a3c51' }}>
          {name}
        </Text>
      ) : null}

      {/* Titre : "Wrap Up" (script, contour blanc) chevauche "2026" (mb -61) */}
      <View style={{ marginTop: 44 * s, alignItems: 'center' }}>
        <Text style={{ fontSize: 240 * s, lineHeight: 280 * s, fontWeight: '900', letterSpacing: -10 * s, color: '#1c3785', marginBottom: (Platform.OS === 'ios' ? -150 : -160) * s }}>
          {year}
        </Text>
        <OutlinedText
          text={tr('wr_wrap_up')}
          color="#197af4"
          stroke={scriptFont ? 8 * s : 5 * s}
          style={{
            fontSize: scriptFont ? 250 * s : 150 * s,
            // iOS rogne les hampes/jambages de la cursive si lineHeight ≈ fontSize :
            // on prend ~1.5× pour contenir tout le glyphe (le chevauchement avec
            // "2026" est rattrapé par le marginBottom négatif ci-dessus).
            lineHeight: scriptFont ? (Platform.OS === 'ios' ? 375 : 300) * s : 180 * s,
            includeFontPadding: true,
            fontFamily: scriptFont || undefined,
            fontStyle: scriptFont ? 'normal' : 'italic',
            fontWeight: scriptFont ? '400' : '800',
            // Police cursive : PAS d'espacement négatif (ça écrase/colle les lettres,
            // illisible sur iOS). Léger négatif seulement pour le fallback italique.
            letterSpacing: scriptFont ? 0 : -3 * s,
          }}
        />
      </View>

      {/* Calendrier de pratique — "unboxé" : directement sur le fond, sans carte */}
      <View style={{ marginTop: 44 * s, width: '100%' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 * s }}>
          <Text style={{ fontSize: 42 * s, fontWeight: '800', color: '#25365e' }}>{heatTitle}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * s }}>
            <Text style={{ fontSize: 21 * s, color: '#8194b9', fontWeight: '700' }}>{tr('wr_less')}</Text>
            {[1, 2, 3, 4].map((l) => (
              <View key={l} style={{ width: 26 * s, height: 26 * s, borderRadius: 6.8 * s, backgroundColor: HEAT[l] }} />
            ))}
            <Text style={{ fontSize: 21 * s, color: '#8194b9', fontWeight: '700' }}>{tr('wr_more')}</Text>
          </View>
        </View>
        {/* Mosaïque = exactement celle de la page Account : 1 carré / jour,
            du 1er janvier à aujourd'hui, flex-wrap sur la largeur du panel. */}
        <ContributionsHeatmap
          contributions={days}
          year={year}
          palette={HEAT}
          fixedWidth={panelInnerW}
          showLegend={false}
          gap={Math.max(2, 4 * s)}
          minSquare={Math.max(8, 24 * s)}
          radius={Math.max(2, 4 * s)}
        />
      </View>

      {/* Stats 2×2 */}
      <View style={{ marginTop: 44 * s, width: '100%', flexDirection: 'row', gap: 24 * s }}>
        <Stat s={s} icon="🔥" value={daysActive} label={tr('wr_stat_days')} />
        <Stat s={s} icon="✅" value={quizzes} label={tr('wr_stat_quizzes')} />
      </View>
      <View style={{ marginTop: 24 * s, width: '100%', flexDirection: 'row', gap: 24 * s }}>
        <Stat s={s} icon="📚" value={wordsMastered} label={tr('wr_stat_words')} />
        <Stat s={s} icon="⚔️" value={duelsWon} label={tr('wr_stat_duels')} />
      </View>

      {/* Zone basse : chat + logo, gardés À L'INTÉRIEUR du cadre (Android ne clippe
          pas les coins arrondis en overflow:hidden, donc aucun débord négatif). */}
      {/* Espace flexible : pousse la rangée du logo tout en bas. */}
      <View style={{ flex: 1, width: '100%' }} />

      {/* Chat : couche pleine largeur qui déborde à gauche (décoratif). */}
      <View pointerEvents="none" style={{ position: 'absolute', left: -padSide, right: -padSide, bottom: 0, top: 0 }}>
        <View style={{ position: 'absolute', left: 10 * s, bottom: 12 * s, width: 360 * s, height: 5 * s, borderRadius: 5 * s, backgroundColor: 'rgba(20,33,71,0.12)' }} />
        <Image source={CAT} style={{ position: 'absolute', left: 6 * s, bottom: 4 * s, width: 560 * s, height: 560 * s * (202 / 500), resizeMode: 'contain' }} />
      </View>

      {/* Logo : élément de FLUX right-aligné dans la boîte de contenu (qui respecte
          le padding du cadre) → même marge à droite que les cartes de stats.
          Placé en dernier → dessiné au-dessus du chat. */}
      <View style={{ width: '100%', alignItems: 'flex-end', marginBottom: 60 * s }}>
        <Image source={LOGO} style={{ width: 96 * s, height: 96 * s, borderRadius: 48 * s }} />
      </View>
    </View>
  );
});

export default WrappedCard;
