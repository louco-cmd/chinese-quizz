import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { View, Text, Pressable, ScrollView, Animated, Easing, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { getAdminStats } from '../api';
import { useT } from '../i18n';
import { COLORS, TAB_CLEARANCE, SHADOW_CARD } from '../theme';
import CatLoader from '../components/CatLoader';
import { ErrorRetry } from '../components/ErrorRetry';
import ScrubChart from '../components/ScrubChart';
import { CountUp } from '../components/quizJuice';
import useAndroidBack from '../useAndroidBack';

// Écran admin-only (403 sinon) : activité + rétention, façon néobanque.
// "Actif" = a fait une action (révision, quiz, duel lancé, coins dépensés) ; les
// ouvertures d'app ne sont pas loggées. La période vaut pour la courbe et les actions.

const INK = '#1a1a2e';
const KEPT = COLORS.jiayou; // couple bleu/orange validé pour le daltonisme
const FRESH = '#e8590c';
const PERIODS = [[7, '7 days'], [30, '30 days'], [90, '90 days']];
const METRICS = [
  { key: 'active', tab: 'Active', title: 'Active users', day: 'active' },
  { key: 'signups', tab: 'Sign-ups', title: 'New sign-ups', day: 'new' },
  { key: 'quizzes', tab: 'Quizzes', title: 'Quizzes played', day: 'played' },
  { key: 'total', tab: 'Total', title: 'Total users', day: 'users' },
];
const ACTIONS = [
  { key: 'captures', icon: 'add-circle', label: 'Words captured' },
  { key: 'quizzes', icon: 'school', label: 'Quizzes played' },
  { key: 'packs', icon: 'storefront', label: 'Packs bought' },
  { key: 'duels', icon: 'game-controller', label: 'Duels started' },
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (iso) => { const [, m, d] = iso.split('-'); return `${+d} ${MONTHS[+m - 1]}`; };
const pctText = (v) => (v == null ? '—' : `${Math.round(v)}%`);

// Écart avec la période précédente. Rien à comparer → pas de pastille.
function Delta({ now, prev, onBlue = false }) {
  if (!prev) return null;
  const pct = Math.round(((now - prev) / prev) * 100);
  const color = onBlue ? '#fff' : pct > 0 ? '#157347' : pct < 0 ? '#c92a2a' : COLORS.muted;
  const bg = onBlue ? 'rgba(255,255,255,0.18)' : pct > 0 ? '#e6f6ec' : pct < 0 ? '#fdecec' : COLORS.lineSoft;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
      <Ionicons name={pct > 0 ? 'arrow-up' : pct < 0 ? 'arrow-down' : 'remove'} size={12} color={color} />
      <Text style={{ fontSize: 12.5, fontWeight: '800', color }}>{Math.abs(pct)}%</Text>
    </View>
  );
}

function Card({ title, sub, children }) {
  return (
    <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 18, marginTop: 14, ...SHADOW_CARD }}>
      <Text style={{ fontSize: 17, fontWeight: '800', color: INK }}>{title}</Text>
      {sub ? <Text style={{ fontSize: 13, color: COLORS.muted, marginTop: 2, lineHeight: 18 }}>{sub}</Text> : null}
      {children}
    </View>
  );
}

// Barre horizontale qui se remplit.
function GrowBar({ ratio }) {
  const [w, setW] = useState(0);
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: ratio, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [ratio]);
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: 6, borderRadius: 3, backgroundColor: '#e8f0ff', overflow: 'hidden', marginTop: 7 }}>
      <Animated.View style={{ height: 6, width: w, borderRadius: 3, backgroundColor: KEPT, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-w, 0] }) }] }} />
    </View>
  );
}

// Actifs par semaine : déjà là la semaine d'avant (bleu) + nouveaux ou de retour (orange).
function WeekBars({ weeks, selected, onSelect }) {
  const H = 130;
  const max = Math.max(...weeks.map((w) => w.active), 1);
  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(grow, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(); }, []);
  const axis = { fontSize: 11.5, fontWeight: '600', color: COLORS.muted };
  const rounded = { borderTopLeftRadius: 4, borderTopRightRadius: 4 };
  return (
    <View style={{ marginTop: 16 }}>
      <View style={{ height: H, overflow: 'hidden', borderBottomWidth: 1, borderBottomColor: '#dfe3ea' }}>
        <Animated.View style={{ flex: 1, flexDirection: 'row', transform: [{ translateY: grow.interpolate({ inputRange: [0, 1], outputRange: [H, 0] }) }] }}>
          {weeks.map((w, i) => {
            const kept = (w.retained / max) * (H - 6);
            const fresh = (w.new_or_back / max) * (H - 6);
            return (
              <Pressable key={w.week_start} onPress={() => onSelect(i)} accessibilityRole="button"
                accessibilityLabel={`Week of ${shortDate(w.week_start)}: ${w.active} active, ${w.retained} kept`}
                style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center', opacity: i === selected ? 1 : 0.42 }}>
                {fresh > 0 ? <View style={{ width: '62%', maxWidth: 24, height: Math.max(2, fresh - 2), backgroundColor: FRESH, marginBottom: kept > 0 ? 2 : 0, ...rounded }} /> : null}
                {kept > 0 ? <View style={{ width: '62%', maxWidth: 24, height: Math.max(2, kept), backgroundColor: KEPT, ...(fresh > 0 ? null : rounded) }} /> : null}
              </Pressable>
            );
          })}
        </Animated.View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        <Text style={axis}>{shortDate(weeks[0].week_start)}</Text>
        <Text style={axis}>max {max}</Text>
        <Text style={axis}>{shortDate(weeks[weeks.length - 1].week_start)}</Text>
      </View>
    </View>
  );
}

function Legend({ color, label, value }) {
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 17, fontWeight: '800', color: INK }}>{value}</Text>
        <Text style={{ fontSize: 12, color: COLORS.muted }}>{label}</Text>
      </View>
    </View>
  );
}

// Vue tableau : toutes les valeurs du graphe, sans avoir à toucher les barres.
function WeekTable({ weeks }) {
  const rows = [
    ['Week', 'Active', 'Kept', 'New', 'Came back'],
    ...[...weeks].reverse().map((w) => [shortDate(w.week_start), w.active, w.retained, w.new_or_back, pctText(w.retention_pct)]),
  ];
  return (
    <View style={{ marginTop: 10 }}>
      {rows.map((row, i) => (
        <View key={i} style={{ flexDirection: 'row', paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderTopColor: COLORS.lineSoft }}>
          {row.map((c, j) => (
            <Text key={j} style={{ flex: j === 0 || j === 4 ? 1.3 : 1, textAlign: j ? 'right' : 'left', fontSize: i ? 14 : 12, fontWeight: '600', color: i ? INK : COLORS.muted, fontVariant: ['tabular-nums'] }}>{c}</Text>
          ))}
        </View>
      ))}
    </View>
  );
}

export default function AdminStatsScreen({ onBack }) {
  const { t } = useT();
  useAndroidBack(() => { onBack?.(); return true; }, true, [onBack]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState('active');
  const [scrub, setScrub] = useState(null); // index du jour touché sur la courbe
  const [week, setWeek] = useState(null);   // semaine touchée (défaut : la dernière)
  const [details, setDetails] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try { setData(await getAdminStats()); } catch (e) { setError(e.message); } finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const total = data?.summary?.total_users ?? 0;
  // « Total » se reconstitue en remontant les inscriptions depuis aujourd'hui.
  const points = useMemo(() => {
    let run = total;
    const rows = [...(data?.daily || [])].reverse().map((d) => { const v = run; run -= d.signups; return { ...d, total: v }; }).reverse();
    return rows.slice(-days).map((d) => ({ label: shortDate(d.d), value: d[metric] }));
  }, [data, days, metric, total]);

  const BackBtn = (
    <Pressable onPress={onBack} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 2 }}>
      <Ionicons name="chevron-back" size={22} color={COLORS.jiayou} />
      <Text style={{ color: COLORS.jiayou, fontWeight: '600' }}>{t('common_back')}</Text>
    </Pressable>
  );

  if (loading) {
    return <View style={{ flex: 1, backgroundColor: COLORS.page }}>{BackBtn}<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><CatLoader size={110} /></View></View>;
  }
  if (error && !data) {
    return <View style={{ flex: 1, backgroundColor: COLORS.page }}>{BackBtn}<ErrorRetry onRetry={load} /></View>;
  }

  const m = METRICS.find((x) => x.key === metric);
  const p = data?.periods?.[days] || {};
  const now = metric === 'total' ? total : p[metric] ?? 0;
  const prev = metric === 'total' ? total - (p.signups ?? 0) : p[`${metric}_prev`];
  const point = scrub != null ? points[scrub] : null;

  // La 1re semaine de la fenêtre n'a pas de semaine précédente : retour non mesurable.
  const weeks = (data?.weeks || []).filter((w) => w.prev_active != null);
  const avgRet = weeks.length ? weeks.reduce((a, w) => a + w.retention_pct, 0) / weeks.length : null;
  const wi = Math.min(week ?? weeks.length - 1, weeks.length - 1);
  const cur = weeks[wi];
  const topAction = Math.max(...ACTIONS.map((a) => p[a.key] || 0), 1);
  const actions = [...ACTIONS].sort((a, b) => (p[b.key] || 0) - (p[a.key] || 0));

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.page }}>
      {BackBtn}
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={COLORS.jiayou} />}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: TAB_CLEARANCE, width: '100%', maxWidth: 680, alignSelf: 'center' }}
      >
        <Text style={{ fontSize: 28, fontWeight: '900', color: INK, letterSpacing: -0.5 }}>Activity</Text>

        <View style={{ flexDirection: 'row', backgroundColor: '#e9edf4', borderRadius: 999, padding: 4, marginTop: 14 }}>
          {PERIODS.map(([n, label]) => (
            <Pressable key={n} onPress={() => setDays(n)} accessibilityRole="button" accessibilityState={{ selected: days === n }}
              style={{ flex: 1, paddingVertical: 9, borderRadius: 999, alignItems: 'center', backgroundColor: days === n ? '#fff' : 'transparent' }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: days === n ? INK : COLORS.muted }}>{label}</Text>
            </Pressable>
          ))}
        </View>

        {/* Carte vedette : un chiffre, son évolution, la courbe à parcourir au doigt. */}
        <LinearGradient colors={['#3d86ff', COLORS.jiayou, '#1c4fd6']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 26, padding: 20, marginTop: 14 }}>
          <Text style={{ fontSize: 14, fontWeight: '700', color: 'rgba(255,255,255,0.9)' }}>{m.title}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, height: 64 }}>
            {point
              ? <Text style={{ fontSize: 52, fontWeight: '900', color: '#fff', letterSpacing: -1.5 }}>{point.value}</Text>
              : <CountUp key={`${metric}${days}`} to={now} duration={600} style={{ fontSize: 52, fontWeight: '900', color: '#fff', letterSpacing: -1.5 }} />}
            {point ? null : <Delta now={now} prev={prev} onBlue />}
          </View>
          <Text style={{ fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.9)', marginBottom: 14 }}>
            {point ? `${m.day} on ${point.label}` : metric === 'total' ? `+${p.signups ?? 0} in the last ${days} days` : `last ${days} days, vs the ${days} before`}
          </Text>

          {points.length > 1
            ? <ScrubChart points={points} area={metric !== 'total'} onScrub={setScrub} />
            : <Text style={{ color: '#fff', paddingVertical: 40, textAlign: 'center' }}>Not enough data yet.</Text>}

          <View style={{ flexDirection: 'row', gap: 6, marginTop: 16 }}>
            {METRICS.map((x) => {
              const on = x.key === metric;
              return (
                <Pressable key={x.key} onPress={() => setMetric(x.key)} accessibilityRole="button" accessibilityState={{ selected: on }}
                  style={{ flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 999, backgroundColor: on ? '#fff' : 'rgba(255,255,255,0.16)' }}>
                  <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '700', color: on ? COLORS.jiayou : '#fff' }}>{x.tab}</Text>
                </Pressable>
              );
            })}
          </View>
        </LinearGradient>

        {/* Ce que les gens font, façon « catégories de dépenses ». */}
        <Card title="What people do" sub={`Last ${days} days, vs the ${days} before`}>
          {actions.map((a) => (
            <View key={a.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 }}>
              <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: '#e8f0ff', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={a.icon} size={21} color={COLORS.jiayou} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: INK }}>{a.label}</Text>
                  <Delta now={p[a.key] ?? 0} prev={p[`${a.key}_prev`]} />
                  <Text style={{ fontSize: 16, fontWeight: '800', color: INK, minWidth: 40, textAlign: 'right' }}>{(p[a.key] ?? 0).toLocaleString('en-US')}</Text>
                </View>
                <GrowBar ratio={(p[a.key] || 0) / topAction} />
              </View>
            </View>
          ))}
        </Card>

        <Card title="Do they come back?" sub={`Active users per week, last ${weeks.length} full weeks. Tap a bar.`}>
          {cur ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 }}>
                <Text style={{ fontSize: 36, fontWeight: '900', color: INK, letterSpacing: -1 }}>{pctText(cur.retention_pct)}</Text>
                <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, color: COLORS.muted, fontWeight: '600' }}>
                  of the previous week’s users came back, week of {shortDate(cur.week_start)} (average {pctText(avgRet)})
                </Text>
              </View>
              <WeekBars weeks={weeks} selected={wi} onSelect={setWeek} />
              <View style={{ flexDirection: 'row', gap: 12, marginTop: 14 }}>
                <Legend color={FRESH} value={cur.new_or_back} label="new or returning" />
                <Legend color={KEPT} value={cur.retained} label={`kept, out of ${cur.prev_active}`} />
              </View>
              <Pressable onPress={() => setDetails(!details)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingTop: 18 }}>
                <Text style={{ color: COLORS.jiayou, fontWeight: '700', fontSize: 14 }}>{details ? 'Hide the weeks' : 'See every week'}</Text>
                <Ionicons name={details ? 'chevron-up' : 'chevron-down'} size={16} color={COLORS.jiayou} />
              </Pressable>
              {details ? <WeekTable weeks={weeks} /> : null}
            </>
          ) : <Text style={{ fontSize: 14, color: COLORS.muted, marginTop: 12 }}>Not enough data yet.</Text>}
        </Card>

        <Text style={{ fontSize: 12, color: COLORS.muted, marginTop: 14, lineHeight: 17 }}>
          “Active” means the person did something: a review, a quiz, a duel, a capture. Just opening the app isn’t recorded. Today is still in progress.
        </Text>
      </ScrollView>
    </View>
  );
}
