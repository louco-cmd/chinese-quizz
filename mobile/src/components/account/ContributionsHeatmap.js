import { useState } from 'react';
import { View, Text } from 'react-native';
import { useT } from '../../i18n';

// Échelle INVERSÉE (plus de quiz = plus blanc, sur fond bleu), comme l'EJS.
export const LEVEL_BG = [
  'rgba(255,255,255,0.12)',
  'rgba(255,255,255,0.32)',
  'rgba(255,255,255,0.52)',
  'rgba(255,255,255,0.75)',
  '#ffffff',
];

function level(count) {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 6) return 3;
  return 4;
}

function daysUpToToday(year) {
  const out = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(year, 0, 1);
  while (d <= today) {
    out.push(d.toISOString().split('T')[0]);
    d.setDate(d.getDate() + 1);
  }
  return out;
}

// Grille de contributions qui remplit toute la largeur disponible (carrés carrés).
// On mesure la largeur, on calcule un nombre entier de colonnes et une taille de
// carré ENTIÈRE, puis on laisse `gap` gérer l'espacement (pas de marges par case,
// qui désynchronisaient le flex-wrap et faisaient se chevaucher les cases).
//
// Réutilisable : `palette` + `legendColor` pour un fond clair (ex. carte Wrap Up),
// `fixedWidth` quand la largeur est connue (capture hors-écran, pas d'onLayout),
// `showLegend={false}` pour fournir sa propre légende.
export default function ContributionsHeatmap({
  contributions, year, gap = 3, minSquare = 11, radius = 2,
  palette = LEVEL_BG, fixedWidth, showLegend = true,
  legendColor = 'rgba(255,255,255,0.75)',
}) {
  const { t } = useT();
  const [measured, setMeasured] = useState(0);
  const width = fixedWidth || measured;
  const map = {};
  (contributions || []).forEach((c) => { map[c.date] = c.count; });
  const days = daysUpToToday(year);

  const cols = width > 0 ? Math.max(7, Math.floor((width + gap) / (minSquare + gap))) : 0;
  // Taille ENTIÈRE pour éviter les arrondis sub-pixel qui décalent les lignes.
  const size = cols > 0 ? Math.floor((width - gap * (cols - 1)) / cols) : minSquare;
  // Largeur réellement occupée : on cale le conteneur dessus pour éviter tout débord.
  const usedWidth = cols > 0 ? cols * size + gap * (cols - 1) : 0;

  return (
    <View>
      <View onLayout={fixedWidth ? undefined : (e) => setMeasured(e.nativeEvent.layout.width)}>
        {cols > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, width: usedWidth }}>
            {days.map((date) => (
              <View
                key={date}
                style={{
                  width: size, height: size, borderRadius: radius,
                  backgroundColor: palette[level(map[date] || 0)],
                }}
              />
            ))}
          </View>
        )}
      </View>

      {/* Pied : légende Less/More CENTRÉE sous la grille. */}
      {showLegend && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 8 }}>
          <Text style={{ color: legendColor, fontSize: 11 }}>{t('ah_less')}</Text>
          {palette.map((bg, i) => (
            <View key={i} style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: bg }} />
          ))}
          <Text style={{ color: legendColor, fontSize: 11 }}>{t('ah_more')}</Text>
        </View>
      )}
    </View>
  );
}
