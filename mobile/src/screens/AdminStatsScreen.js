import { useEffect, useState, useCallback } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getAdminStats } from '../api';
import { useT } from '../i18n';
import { COLORS, TAB_CLEARANCE, SHADOW_CARD } from '../theme';
import CatLoader from '../components/CatLoader';
import { ErrorRetry } from '../components/ErrorRetry';
import useAndroidBack from '../useAndroidBack';

// Écran admin-only : utilisateurs actifs + rétention/churn hebdomadaire.
// "Actif" = a fait une action (révision, duel, mouvement de coins) — pas une
// simple ouverture d'app (non loggée). Gate serveur : 403 si non-admin.

function Tile({ label, value, sub, color = COLORS.jiayou }) {
  return (
    <View style={{ flex: 1, minWidth: 140, backgroundColor: '#fff', borderRadius: 16, padding: 16, ...SHADOW_CARD }}>
      <Text style={{ fontSize: 30, fontWeight: '900', color, letterSpacing: -0.5 }}>{value}</Text>
      <Text style={{ fontSize: 13, fontWeight: '700', color: '#1a1a2e', marginTop: 2 }}>{label}</Text>
      {sub ? <Text style={{ fontSize: 11.5, color: COLORS.muted, marginTop: 1 }}>{sub}</Text> : null}
    </View>
  );
}

function retColor(pct) {
  if (pct == null) return COLORS.mutedLight;
  if (pct >= 50) return '#1aa251';
  if (pct >= 35) return '#e8a400';
  return '#e24d4d';
}

export default function AdminStatsScreen({ onBack }) {
  const { t } = useT();
  useAndroidBack(() => { onBack?.(); return true; }, true, [onBack]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try { setData(await getAdminStats()); } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const BackBtn = (
    <Pressable onPress={onBack} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 2 }}>
      <Ionicons name="chevron-back" size={22} color={COLORS.jiayou} />
      <Text style={{ color: COLORS.jiayou, fontWeight: '600' }}>{t('common_back')}</Text>
    </Pressable>
  );

  if (loading) {
    return <View style={{ flex: 1, backgroundColor: '#f8f9fa' }}>{BackBtn}<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><CatLoader size={110} /></View></View>;
  }
  if (error) {
    return <View style={{ flex: 1, backgroundColor: '#f8f9fa' }}>{BackBtn}<ErrorRetry onRetry={load} /></View>;
  }

  const s = data?.summary || {};
  const weeks = data?.weeks || [];
  const rated = weeks.filter((w) => w.retention_pct != null);
  const avgRet = rated.length ? Math.round(rated.reduce((a, w) => a + w.retention_pct, 0) / rated.length) : null;
  // Rétention/churn la plus récente (dernière semaine complète).
  const latest = rated.length ? rated[rated.length - 1] : null;

  return (
    <View style={{ flex: 1, backgroundColor: '#f8f9fa' }}>
      {BackBtn}
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: TAB_CLEARANCE, width: '100%', maxWidth: 680, alignSelf: 'center' }}>
        <Text style={{ fontSize: 26, fontWeight: '800', color: '#1a1a2e' }}>📊 Admin · Activity</Text>
        <Text style={{ fontSize: 12.5, color: COLORS.muted, marginTop: 4, marginBottom: 16 }}>
          “Active” = did something (review, duel, coins). App opens aren’t logged.
        </Text>

        {/* Utilisateurs actifs */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
          <Tile label="Weekly active" value={s.active_7d ?? '—'} sub="last 7 days" />
          <Tile label="Monthly active" value={s.active_30d ?? '—'} sub="last 30 days" />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
          <Tile label="New sign-ups" value={s.new_30d ?? '—'} sub="last 30 days" color="#7c3aed" />
          <Tile label="Total users" value={s.total_users ?? '—'} sub={`${s.ever_active ?? 0} ever active`} color="#555" />
        </View>

        {/* Rétention / churn en vedette */}
        {latest ? (
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 18 }}>
            <Tile label="Retention (last wk)" value={`${latest.retention_pct}%`} sub="active, were last wk too" color={retColor(latest.retention_pct)} />
            <Tile label="Churn (last wk)" value={`${latest.churn_pct}%`} sub={avgRet != null ? `avg retention ${avgRet}%` : null} color="#e24d4d" />
          </View>
        ) : null}

        {/* Rétention hebdo semaine par semaine */}
        <Text style={{ fontSize: 13, fontWeight: '800', color: '#1a1a2e', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 8 }}>
          Weekly retention
        </Text>
        <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: 14, ...SHADOW_CARD }}>
          {weeks.length === 0 ? (
            <Text style={{ fontSize: 13, color: COLORS.muted }}>Not enough data yet.</Text>
          ) : (
            [...weeks].reverse().map((w, i) => (
              <View key={w.week_start} style={{ paddingVertical: 9, borderTopWidth: i === 0 ? 0 : 1, borderColor: '#f2f2f4' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#1a1a2e' }}>
                    {w.week_start}
                    <Text style={{ fontWeight: '400', color: COLORS.muted }}>  ·  {w.active} active</Text>
                  </Text>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: retColor(w.retention_pct) }}>
                    {w.retention_pct == null ? '—' : `${w.retention_pct}%`}
                  </Text>
                </View>
                {/* Barre de rétention */}
                <View style={{ height: 8, borderRadius: 4, backgroundColor: '#eef1f5', overflow: 'hidden' }}>
                  <View style={{ height: 8, borderRadius: 4, width: `${Math.max(0, Math.min(100, w.retention_pct || 0))}%`, backgroundColor: retColor(w.retention_pct) }} />
                </View>
                <Text style={{ fontSize: 11, color: COLORS.mutedLight, marginTop: 4 }}>
                  {w.retained} kept{w.prev_active != null ? ` of ${w.prev_active}` : ''} · {w.new_or_back} new/returning
                  {w.churn_pct != null ? ` · ${w.churn_pct}% churn` : ''}
                </Text>
              </View>
            ))
          )}
        </View>

        <Text style={{ fontSize: 11, color: COLORS.mutedLight, marginTop: 12 }}>
          Retention of a week = users active that week who were also active the week before (churn = 100 − retention). The current, incomplete week is excluded.
        </Text>
      </ScrollView>
    </View>
  );
}
