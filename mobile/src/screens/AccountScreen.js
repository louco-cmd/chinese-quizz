import { useEffect, useState, useCallback, useRef } from 'react';
import { View, Pressable, RefreshControl, Platform, useWindowDimensions, PanResponder } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AccountHero from '../components/account/AccountHero';
import AccountCard from '../components/account/AccountCard';
import StatTriplet from '../components/account/StatTriplet';
import MasteryBar from '../components/account/MasteryBar';
import HskStatList from '../components/account/HskStatList';
import RecentQuizzes from '../components/account/RecentQuizzes';
import EditProfilePopup from '../components/account/EditProfilePopup';
import YourMentorsCard from '../components/teachers/YourMentorsCard';
import PacksCard from '../components/account/PacksCard';
import CoursePage from './CoursePage';
import MyTeacherScreen from './MyTeacherScreen';
import ProgressShareCard from '../share/ProgressShareCard';
import { imageShareAvailable, captureAndShare } from '../share/shareImage';
import WrappedShareDrawer from '../share/WrappedShareDrawer';
import { WRAPPED_ENABLED, hasSharedWrapped } from '../share/wrappedConfig';
import { ErrorRetry } from '../components/ErrorRetry';
import { getAccount, getStudentClasses, getUpcomingSessions, prefetchSettings } from '../api';
import { useT } from '../i18n';
import CatLoader from '../components/CatLoader';
// Design-system : surface d'import unique (cf. src/ui/COMPONENTS.md).
import { Screen, Text, Button, Modal, COLORS } from '../ui';

// Tuile de stat d'utilisation (série, jours actifs…) en tête de la carte stats.
// Tuile remplie à emoji (visuel propre à l'account) — on garde le conteneur,
// on utilise les primitives Text pour la typo.
function UsageTile({ icon, value, label, onPress }) {
  const Wrap = onPress ? Pressable : View;
  return (
    <Wrap onPress={onPress} style={{ flex: 1, backgroundColor: '#f6f8fb', borderRadius: 14, paddingVertical: 14, paddingHorizontal: 12, alignItems: 'center' }}>
      {onPress ? (
        <Ionicons name="arrow-forward-circle" size={18} color="#c4ccd6" style={{ position: 'absolute', top: 8, right: 8 }} />
      ) : null}
      <Text style={{ fontSize: 20 }}>{icon}</Text>
      <Text weight="800" color="#111" style={{ fontSize: 26, lineHeight: 30, marginTop: 2 }}>{value}</Text>
      <Text variant="caption" align="center" style={{ marginTop: 2 }}>{label}</Text>
    </Wrap>
  );
}

export default function AccountScreen({ onLogout, onNavigate, onStartQuiz, onOpenTrophies, onVideoCall }) {
  const { t } = useT();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [classes, setClasses] = useState(null); // { mentors, tasks }
  const [upcomingSessions, setUpcomingSessions] = useState([]);
  const [mentorView, setMentorView] = useState(null); // prof ouvert (page « mon prof »)
  const [courseId, setCourseId] = useState(null); // task ouverte
  const [shareOpen, setShareOpen] = useState(false); // popup "partager ma progression"
  const [sharing, setSharing] = useState(false);
  const shareCardRef = useRef(null);
  const [wrappedOpen, setWrappedOpen] = useState(false); // drawer "récap annuel Wrap Up"
  const [wrappedShared, setWrappedShared] = useState(false); // story déjà partagée → bloc secondaire
  const { width } = useWindowDimensions();
  const isDesktop = width >= 992;

  // Swipe vers la GAUCHE → ouvre les réglages. On ne capture QUE les gestes
  // clairement horizontaux (sinon le scroll vertical de la page serait volé).
  const navRef = useRef(onNavigate);
  navRef.current = onNavigate;
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dx < -18 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
      onPanResponderRelease: (_, g) => {
        if (g.dx < -55 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4) navRef.current?.('settings');
      },
    })
  ).current;
  const hPad = isDesktop ? 24 : 16;

  const load = useCallback(async () => {
    setError('');
    try {
      const [acc, cls, upcoming] = await Promise.all([
        getAccount(),
        getStudentClasses().catch(() => null),
        getUpcomingSessions().catch(() => ({ sessions: [] })),
      ]);
      setData(acc);
      setClasses(cls);
      setUpcomingSessions(upcoming?.sessions || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // A-t-on déjà partagé la story Wrap Up de cette année ? (flag local OTA-safe)
  useEffect(() => {
    if (data?.year == null) return;
    let alive = true;
    hasSharedWrapped(data.year).then((v) => { if (alive) setWrappedShared(v); });
    return () => { alive = false; };
  }, [data?.year]);
  // Précharge les réglages en arrière-plan → slide vers Settings instantané.
  useEffect(() => { prefetchSettings(); }, []);

  // Sous-vues
  if (mentorView) {
    return (
      <MyTeacherScreen
        teacherId={mentorView.teacher_id || mentorView.id}
        teacherName={mentorView.name}
        onBack={() => { setMentorView(null); load(); }}
        onVideoCall={onVideoCall}
      />
    );
  }
  if (courseId) return <CoursePage lessonId={courseId} onBack={() => { setCourseId(null); load(); }} />;

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.page }}>
        <CatLoader size={110} />
      </View>
    );
  }
  if (error) {
    return <View style={{ flex: 1, backgroundColor: COLORS.page }}><ErrorRetry error={error} onRetry={load} /></View>;
  }

  const activeDays = (data.contributions || []).filter((c) => c.count > 0).length;
  // Jours de repos = jours écoulés depuis le PREMIER jour d'apprentissage (cette
  // année) jusqu'à aujourd'hui, moins les jours actifs. Cadrage positif : les
  // pauses font partie de l'apprentissage (jamais de culpabilité, pas de streak).
  const activeDates = (data.contributions || []).filter((c) => c.count > 0).map((c) => c.date).sort();
  let restDays = 0;
  if (activeDates.length) {
    const first = new Date(activeDates[0]);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const span = Math.floor((today - first) / 86400000) + 1; // inclusif
    restDays = Math.max(0, span - activeDays);
  }
  const learningChinese = (data.learning_lang || (data.quizDirection !== 'zh→en' ? 'zh' : 'en')) === 'zh';
  const total = data.mastery?.total || 0;
  const pinyinDist = data.mastery?.pinyin || {};
  const charDist = data.mastery?.character || {};
  const readingDist = data.mastery?.reading || {};
  const pinyinPct = total > 0 ? Math.round(((pinyinDist.mastered || 0) / total) * 100) : 0;
  const charPct = total > 0 ? Math.round(((charDist.mastered || 0) / total) * 100) : 0;
  const readingPct = total > 0 ? Math.round(((readingDist.mastered || 0) / total) * 100) : 0;

  // Entrée "Jiayou Wrap Up". `secondary` = story déjà partagée → fond gris, placée
  // après les statistiques au lieu de trôner en tête.
  const wrapEntry = (secondary) => (
    <Pressable
      onPress={() => setWrappedOpen(true)}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 12,
        backgroundColor: secondary ? '#f1f3f5' : COLORS.jiayou,
        borderRadius: 18, paddingVertical: 16, paddingHorizontal: 18, marginBottom: 16,
      }}
    >
      <Text style={{ fontSize: 24 }}>🎉</Text>
      <View style={{ flex: 1 }}>
        <Text weight="800" color={secondary ? '#1a1a2e' : '#fff'} style={{ fontSize: 16 }}>{t('wr_entry')}</Text>
        <Text color={secondary ? COLORS.muted : 'rgba(255,255,255,0.85)'} style={{ fontSize: 13, marginTop: 1 }}>{t('wr_subtitle')}</Text>
      </View>
      <Ionicons name="chevron-forward" size={22} color={secondary ? COLORS.muted : 'rgba(255,255,255,0.9)'} />
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.page }} {...pan.panHandlers}>
      {/* edges=[] (monté sous le Header), padded/center=false : le hero est
          plein largeur, le corps gère lui-même son maxWidth + padding. */}
      <Screen
        edges={[]}
        padded={false}
        center={false}
        maxWidth={99999}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={COLORS.jiayou} />
        }
      >
        <AccountHero
          name={data.name}
          tagline={data.tagline}
          country={data.country}
          avatarIcon={data.avatar_icon}
          avatarColor={data.avatar_color}
          year={data.year}
          activeDays={activeDays}
          restDays={restDays}
          contributions={data.contributions}
          hPad={hPad}
          onEdit={() => setEditing(true)}
          onShare={imageShareAvailable() ? () => setShareOpen(true) : undefined}
        />

        {/* Corps centré et borné à 1200px comme .account-layout de l'EJS */}
        <View style={{ width: '100%', maxWidth: 1200, alignSelf: 'center', paddingHorizontal: hPad, paddingVertical: 16 }}>
          {/* Entrée "Jiayou Wrap Up" — en tête (primaire) tant que la story n'est
              pas partagée ; une fois partagée → rétrogradée en bloc secondaire
              après les statistiques (plus bas). */}
          {WRAPPED_ENABLED && !wrappedShared && wrapEntry(false)}

          <View style={isDesktop ? { flexDirection: 'row', alignItems: 'flex-start', gap: 24 } : null}>
            {/* ── Colonne gauche : Your info (sticky sur desktop) ── */}
            <View
              style={
                isDesktop
                  ? [{ flex: 4 }, Platform.OS === 'web' ? { position: 'sticky', top: 16 } : null]
                  : null
              }
            >
              <AccountCard icon="stats-chart-outline" title={t('ac_your_stats')}>
                {/* Stats d'utilisation en tête : mots connus + rang en duel */}
                <View style={{ flexDirection: 'row', gap: 12, marginBottom: 16 }}>
                  <UsageTile icon="📖" value={data.wordsKnown ?? 0} label={data.wordsKnown === 1 ? t('ac_word_known') : t('ac_words_known')} />
                  <UsageTile
                    icon="🏆"
                    value={data.trophiesEarned ?? 0}
                    label={(data.trophiesEarned ?? 0) === 1 ? t('ac_trophy_earned') : t('ac_trophies_earned')}
                    onPress={() => onOpenTrophies?.()}
                  />
                </View>

                <StatTriplet words={data.words} quizzes={data.quizzes} duels={data.duels} />

                <View style={{ marginTop: 16 }}>
                  {/* zh : Pinyin + Caractères + Lecture. non-zh : Écriture + Lecture. */}
                  <MasteryBar
                    dist={pinyinDist}
                    total={total}
                    caption={`${pinyinPct}% ${learningChinese ? t('ac_pinyin_mastered') : t('ac_writing_mastered')}`}
                  />
                  {learningChinese && (
                    <MasteryBar dist={charDist} total={total} caption={`${charPct}% ${t('ac_chars_mastered')}`} />
                  )}
                  <MasteryBar dist={readingDist} total={total} caption={`${readingPct}% ${t('ac_reading_mastered')}`} />
                </View>
              </AccountCard>

              {/* Story déjà partagée → entrée Wrap Up en secondaire, juste après les stats. */}
              {WRAPPED_ENABLED && wrappedShared && wrapEntry(true)}
            </View>

            {/* ── Colonne droite : mentors + stats + quiz récents ── */}
            <View style={isDesktop ? { flex: 8 } : null}>
              {(classes && classes.mentors && classes.mentors.length > 0) || upcomingSessions.filter((u) => !u.i_am_teacher).length > 0 ? (
                <YourMentorsCard
                  mentors={classes?.mentors || []}
                  tasks={classes?.tasks || []}
                  upcomingSessions={upcomingSessions}
                  onOpenMentor={(m) => setMentorView(m)}
                  onOpenTask={(t) => setCourseId(t.id)}
                  onJoinLesson={(id) => onVideoCall?.(id)}
                  onChanged={load}
                />
              ) : null}

              {data.hsk && data.hsk.length > 0 && (
                <AccountCard icon="search-outline" title={t('ac_stats_on_words')}>
                  <HskStatList items={data.hsk} isChinese={learningChinese} />
                </AccountCard>
              )}

              <AccountCard icon="time-outline" title={t('ac_recent_quizzes')} actionLabel={t('ac_start_new_quiz')} onPress={() => onNavigate?.('quiz')}>
                <RecentQuizzes quizzes={data.recentQuizzes} />
              </AccountCard>

              <PacksCard onNavigate={onNavigate} onStartQuiz={onStartQuiz} />
            </View>
          </View>

        </View>
      </Screen>

      <EditProfilePopup
        visible={editing}
        initial={{ name: data.name, tagline: data.tagline, country: data.country, avatar_icon: data.avatar_icon, avatar_color: data.avatar_color }}
        onClose={() => setEditing(false)}
        onSaved={(u) => setData((d) => ({ ...d, ...u }))}
      />

      {/* Partager ma progression : aperçu de la carte + partage image natif. */}
      <Modal visible={shareOpen} onClose={() => { if (!sharing) setShareOpen(false); }} maxWidth={400}>
        <Text variant="subtitle" weight="800" align="center" style={{ marginBottom: 14 }}>{t('sh_title')}</Text>
        <View style={{ alignItems: 'center', marginBottom: 18 }}>
          <ProgressShareCard
            ref={shareCardRef}
            name={data.name}
            avatarIcon={data.avatar_icon}
            avatarColor={data.avatar_color}
            learningLang={data.learning_lang}
            nativeLang={data.native_lang}
            words={total}
            masteredPct={pinyinPct}
            learningDays={activeDays}
            restDays={restDays}
            t={t}
          />
        </View>
        <Button
          title={t('sh_share_btn')}
          icon="share-social"
          loading={sharing}
          fullWidth
          onPress={async () => { setSharing(true); await captureAndShare(shareCardRef, { dialogTitle: t('sh_title') }); setSharing(false); }}
        />
      </Modal>

      {/* Récap annuel "Jiayou Wrap Up" (drawer + partage story). */}
      <WrappedShareDrawer visible={wrappedOpen} onClose={() => setWrappedOpen(false)} onShared={() => setWrappedShared(true)} t={t} />
    </View>
  );
}
