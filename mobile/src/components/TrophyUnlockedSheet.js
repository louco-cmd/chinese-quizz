import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BottomSheet from '../ui/BottomSheet';
import Feet from './Feet';
import { CAT_META } from '../screens/TrophiesScreen';
import { useT } from '../i18n';
import { COLORS } from '../theme';

// Premier usage du BottomSheet : célébrer l'obtention d'un (ou plusieurs) trophée(s).
// `trophies` = liste { cat, target, unit, reward } (issue de newlyUnlocked, enrichie
// de l'unité). onViewAll → page Trophées. onClose → fermer.
// Repli robuste aux décalages d'OTA : si la clé de traduction manque (le backend peut
// attribuer une catégorie que le bundle client ne connaît pas encore), on humanise
// l'unité (days_away → « days away ») plutôt que d'afficher « tru_days_away ».
function unitLabel(t, unit) {
  const key = 'tru_' + unit;
  const label = t(key);
  return label === key ? String(unit || '').replace(/_/g, ' ') : label;
}
// Trophées « échec » (anti-héros) : on célèbre le NOM accrocheur de la catégorie
// (« Le revenant »…) plutôt que le palier, c'est plus marrant. Marqués `failure`
// dans CAT_META. Repli humanisé si la clé manque (décalage OTA).
function isFail(cat) { return !!(CAT_META[cat] || {}).failure; }
function failName(t, cat) {
  const key = 'trc_' + cat;
  const label = t(key);
  return label === key ? String(cat || '').replace(/_/g, ' ') : label;
}

export default function TrophyUnlockedSheet({ visible, trophies = [], onClose, onViewAll }) {
  const { t } = useT();
  const list = trophies || [];
  const multi = list.length > 1;
  const totalReward = list.reduce((s, x) => s + (x.reward || 0), 0);
  const hero = list[0] ? (CAT_META[list[0].cat] || { icon: 'ribbon', color: COLORS.jiayou }) : { icon: 'ribbon', color: COLORS.jiayou };

  return (
    <BottomSheet visible={visible} onClose={onClose}>
      {/* Médaille héro */}
      <View style={{ alignItems: 'center', marginBottom: 6 }}>
        <View style={{ width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: hero.color }}>
          <Ionicons name={hero.icon} size={44} color="#fff" />
        </View>
        {!multi && list[0] ? (
          <>
            <Text style={{ fontSize: 12, fontWeight: '800', color: hero.color, letterSpacing: 1, textTransform: 'uppercase', marginTop: 14, textAlign: 'center' }}>
              {isFail(list[0].cat) ? t('tsheet_fail') : t('tsheet_title')}
            </Text>
            <Text style={{ fontSize: 22, fontWeight: '800', color: '#1a1a2e', marginTop: 4, textAlign: 'center' }}>
              {isFail(list[0].cat) ? failName(t, list[0].cat) : `${list[0].target} ${unitLabel(t, list[0].unit)}`}
            </Text>
          </>
        ) : (
          <Text style={{ fontSize: 22, fontWeight: '800', color: '#1a1a2e', marginTop: 14, textAlign: 'center' }}>
            {t('tsheet_title_multi').replace('{n}', String(list.length))}
          </Text>
        )}
      </View>

      {/* Liste (si plusieurs) ou récompense unique */}
      {multi ? (
        <View style={{ marginTop: 12, gap: 8 }}>
          {list.map((x, i) => {
            const m = CAT_META[x.cat] || { icon: 'ribbon', color: COLORS.jiayou };
            return (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#f6f8fb', borderRadius: 14, padding: 12 }}>
                <View style={{ width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: m.color }}>
                  <Ionicons name={m.icon} size={20} color="#fff" />
                </View>
                <Text style={{ flex: 1, fontSize: 14.5, fontWeight: '700', color: '#1a1a2e' }}>
                  {isFail(x.cat) ? `${failName(t, x.cat)} · ${x.target}` : `${x.target} ${unitLabel(t, x.unit)}`}
                </Text>
                <Text style={{ fontSize: 13, fontWeight: '800', color: '#856404' }}>+{x.reward} <Feet size={12} color="#856404" /></Text>
              </View>
            );
          })}
        </View>
      ) : null}

      {/* Récompense totale */}
      {totalReward > 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#fff8e1', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, alignSelf: 'center', marginTop: 16 }}>
          <Ionicons name="add-circle" size={16} color="#d97706" />
          <Text style={{ color: '#856404', fontWeight: '800', fontSize: 14 }}>{totalReward} {t('tsheet_reward')}</Text>
        </View>
      ) : null}

      {/* Actions */}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 22 }}>
        <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: '#f1f3f5', borderRadius: 999, paddingVertical: 14, alignItems: 'center' }}>
          <Text style={{ color: '#1a1a2e', fontWeight: '700', fontSize: 15 }}>{t('tsheet_nice')}</Text>
        </Pressable>
        <Pressable onPress={onViewAll} style={{ flex: 1, backgroundColor: COLORS.jiayou, borderRadius: 999, paddingVertical: 14, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
          <Ionicons name="trophy" size={16} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>{t('tsheet_view')}</Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}
