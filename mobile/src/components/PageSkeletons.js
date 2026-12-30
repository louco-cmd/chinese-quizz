import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS } from '../theme';

// Squelettes de chargement : la page se dessine en gris à sa vraie place, balayée par un
// reflet, puis le contenu la remplace sans que rien ne bouge. Un par type de page.

// Ni ombre ni bordure ici : sous Android, une ombre (elevation) dans une vue en fondu
// laisse un cadre gris autour de chaque bloc.
const GREY = '#eff2f6';
const PALE = '#f4f6f9';
const ON_BLUE = 'rgba(255,255,255,0.13)';

// Conteneur : apparaît après un court délai (rien ne clignote si la réponse est rapide)
// et porte UN reflet commun, donc une seule animation par page.
export function Shimmer({ children, style, glow = 0.55 }) {
  const [w, setW] = useState(0);
  const fade = useRef(new Animated.Value(0)).current;
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const show = Animated.timing(fade, { toValue: 1, delay: 150, duration: 400, easing: Easing.out(Easing.quad), useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(x, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.delay(350),
    ]));
    show.start(); loop.start();
    return () => { show.stop(); loop.stop(); };
  }, []);
  const band = Math.max(200, w * 0.8);
  return (
    <Animated.View
      accessibilityRole="progressbar" accessibilityLabel="Loading" pointerEvents="none"
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[{ width: '100%', overflow: 'hidden', opacity: fade }, style]}
    >
      {children}
      {w ? (
        <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: band, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-band, w] }) }] }}>
          <LinearGradient colors={['rgba(255,255,255,0)', `rgba(255,255,255,${glow})`, 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const B = ({ w = '100%', h = 12, r = 6, c = GREY, style }) => <View style={[{ width: w, height: h, borderRadius: r, backgroundColor: c }, style]} />;
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const Card = ({ children, style }) => <View style={[{ backgroundColor: '#fff', borderRadius: 16, marginBottom: 14 }, style]}>{children}</View>;
const Page = ({ children, maxWidth = 720, style }) => (
  <Shimmer style={{ flex: 1, backgroundColor: COLORS.page }}>
    <View style={[{ width: '100%', maxWidth, alignSelf: 'center', padding: 16 }, style]}>{children}</View>
  </Shimmer>
);

// Titre de carte (icône + libellé), séparé du corps par un filet.
const CardHead = () => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 18, height: 50 }}>
    <B w={18} h={18} r={5} /><B w={120} h={14} />
  </View>
);
const Row = ({ i, last, avatar = 40, square }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
    <B w={avatar} h={avatar} r={square ? 11 : avatar / 2} />
    <View style={{ flex: 1, gap: 8 }}><B w={['58%', '44%', '66%', '50%'][i % 4]} h={13} /><B w={['36%', '52%', '40%', '30%'][i % 4]} h={10} /></View>
    <B w={38} h={14} />
  </View>
);
const Stats = ({ n = 4, py = 20 }) => (
  <View style={{ flexDirection: 'row', paddingVertical: py }}>
    {times(n, (i) => <View key={i} style={{ flex: 1, alignItems: 'center', gap: 9 }}><B w={36} h={22} /><B w={50} h={10} /></View>)}
  </View>
);

// Ligne de chiffres seule, pour une carte dont le titre est déjà affiché.
export function StatsSkeleton() {
  return <Shimmer><Stats py={2} /></Shimmer>;
}

export function RowsSkeleton({ rows = 4, style }) {
  return <Shimmer style={style}>{times(rows, (i) => <Row key={i} i={i} last={i === rows - 1} />)}</Shimmer>;
}

// Page générique : deux cartes de liste.
export function PageSkeleton({ title = false }) {
  return (
    <Page>
      {title ? <B w={170} h={24} r={8} style={{ marginTop: 6, marginBottom: 20 }} /> : null}
      <Card><CardHead /><Stats n={3} /></Card>
      {[3, 4].map((n) => <Card key={n}><CardHead /><View style={{ paddingHorizontal: 18 }}>{times(n, (i) => <Row key={i} i={i} last={i === n - 1} />)}</View></Card>)}
    </Page>
  );
}

export function PackGridSkeleton({ columns = 2 }) {
  return (
    <Shimmer style={{ overflow: 'visible' }}>
      {times(3, (r) => (
        <View key={r} style={{ flexDirection: 'row', gap: 18, marginBottom: 18 }}>
          {times(columns, (i) => (
            <Card key={i} style={{ flex: 1, height: 192, overflow: 'hidden', marginBottom: 0 }}>
              <B h={72} r={0} c={PALE} />
              <View style={{ padding: 11, flex: 1 }}>
                <B w={(r + i) % 2 ? '80%' : '62%'} h={14} style={{ marginTop: 2 }} />
                <B w="70%" h={9} style={{ marginTop: 8 }} />
                <B h={9} style={{ marginTop: 11 }} /><B w="55%" h={9} style={{ marginTop: 6 }} />
                <View style={{ flex: 1 }} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><B w={42} h={15} /><B w={58} h={9} /></View>
              </View>
            </Card>
          ))}
        </View>
      ))}
    </Shimmer>
  );
}

// Collection : pastille filtre, carte-mot et ses voisines qui dépassent, flèches.
export function CollectionSkeleton({ cardW, cardH, gap }) {
  const { width } = useWindowDimensions();
  const off = (width - cardW) / 2;
  const side = { position: 'absolute', width: cardW * 0.92, height: cardH * 0.92, top: cardH * 0.04, borderRadius: 24, backgroundColor: '#fff' };
  return (
    <Shimmer style={{ flex: 1, backgroundColor: COLORS.page, paddingTop: 16, alignItems: 'center' }}>
      <View style={{ width: cardW, alignItems: 'flex-end', marginBottom: 10 }}><B w={84} h={36} r={18} /></View>
      <View style={{ width: '100%', height: cardH }}>
        <View style={[side, { right: off + cardW + gap }]} />
        <View style={[side, { left: off + cardW + gap }]} />
        <View style={{ width: cardW, height: cardH, alignSelf: 'center', backgroundColor: '#fff', borderRadius: 24, padding: 18 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><B w={64} h={20} r={8} /><B w={50} h={22} r={8} /></View>
          <B h={cardH * 0.34} r={16} c={PALE} style={{ marginTop: 18 }} />
          <B w={96} h={18} r={8} style={{ alignSelf: 'center', marginTop: 22 }} />
          <B w={140} h={12} style={{ alignSelf: 'center', marginTop: 14 }} />
          <View style={{ flex: 1 }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><B w={44} h={44} r={22} /><B w={84} h={44} r={22} /><B w={44} h={44} r={22} /></View>
        </View>
      </View>
      <View style={{ width: cardW, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 20 }}><B w={46} h={46} r={23} /><B w={130} h={11} /><B w={46} h={46} r={23} /></View>
    </Shimmer>
  );
}

export function DuelsSkeleton() {
  return (
    <Page maxWidth={1200}>
      <Card><CardHead /><Stats /></Card>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        {[0, 1].map((i) => (
          <View key={i} style={{ flex: 1, height: 118, borderRadius: 16, backgroundColor: GREY, marginBottom: 14, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <B w={30} h={30} r={9} c="#e4e9f0" /><B w="60%" h={13} c="#e4e9f0" /><B w="44%" h={10} c="#e4e9f0" />
          </View>
        ))}
      </View>
      {[3, 3].map((n, k) => <Card key={k}><CardHead /><View style={{ paddingHorizontal: 18 }}>{times(n, (i) => <Row key={i} i={i + k} last={i === n - 1} />)}</View></Card>)}
    </Page>
  );
}

// Compte : le bandeau bleu est là tout de suite (couleur réelle), seul son contenu attend.
export function AccountSkeleton({ hPad = 16 }) {
  return (
    <Shimmer glow={0.1} style={{ flex: 1, backgroundColor: COLORS.page }}>
      <View style={{ backgroundColor: COLORS.jiayou, paddingHorizontal: hPad, paddingTop: 20, paddingBottom: 18 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <B w={44} h={44} r={22} c={ON_BLUE} />
          <View style={{ flex: 1, gap: 9 }}><B w={110} h={18} c={ON_BLUE} /><B w={150} h={12} c={ON_BLUE} /></View>
          <B w={73} h={32} r={16} c={ON_BLUE} />
        </View>
        <B h={210} r={10} c="rgba(255,255,255,0.08)" style={{ marginTop: 24 }} />
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 30 }}><B w={undefined} h={41} r={21} c={ON_BLUE} style={{ flex: 1 }} /><B w={undefined} h={41} r={21} c={ON_BLUE} style={{ flex: 1 }} /></View>
      </View>
      <View style={{ width: '100%', maxWidth: 1200, alignSelf: 'center', paddingHorizontal: hPad, paddingVertical: 16 }}>
        <B h={83} r={18} style={{ marginBottom: 16 }} />
        <Card style={{ padding: 20 }}>
          <B w={140} h={15} style={{ marginBottom: 18 }} />
          <View style={{ flexDirection: 'row', gap: 12 }}><B w={undefined} h={92} r={14} style={{ flex: 1 }} /><B w={undefined} h={92} r={14} style={{ flex: 1 }} /></View>
          <Stats n={3} />
        </Card>
      </View>
    </Shimmer>
  );
}

export function SettingsSkeleton({ hPad = 16 }) {
  return (
    <Page maxWidth={600} style={{ paddingHorizontal: hPad, paddingTop: 48 }}>
      {[3, 4, 3].map((n, k) => (
        <View key={k} style={{ marginBottom: 10 }}>
          <B w={96} h={10} style={{ marginLeft: 16, marginBottom: 10 }} />
          <Card style={{ paddingHorizontal: 14 }}>{times(n, (i) => <Row key={i} i={i + k} last={i === n - 1} avatar={32} square />)}</Card>
        </View>
      ))}
    </Page>
  );
}

export function TrophiesSkeleton() {
  return (
    <Page maxWidth={640} style={{ paddingTop: 12 }}>
      <B w={150} h={26} r={8} /><B w={190} h={12} style={{ marginTop: 11, marginBottom: 18 }} />
      {[4, 4].map((n, k) => <Card key={k} style={{ paddingHorizontal: 14, paddingTop: 14, paddingBottom: 6 }}><B w={120} h={13} />{times(n, (i) => <Row key={i} i={i + k} last={i === n - 1} />)}</Card>)}
    </Page>
  );
}

// Portefeuille : posé sous le bandeau du solde, déjà affiché.
export function BankSkeleton() {
  return (
    <Page maxWidth={560} style={{ paddingTop: 46 }}>
      <Card style={{ marginBottom: 18 }}><Stats n={3} /></Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}><B w={70} h={16} /><B w={164} h={30} r={15} /></View>
      <Card style={{ paddingHorizontal: 16 }}>{times(6, (i) => <Row key={i} i={i} last={i === 5} avatar={36} />)}</Card>
    </Page>
  );
}

export function MessagesSkeleton() {
  return (
    <Page>
      <B w={54} h={14} style={{ marginTop: 3, marginBottom: 20 }} /><B w={130} h={22} r={7} style={{ marginBottom: 20 }} />
      {times(5, (i) => <Card key={i} style={{ paddingHorizontal: 16, marginBottom: 10 }}><Row i={i} last avatar={44} /></Card>)}
    </Page>
  );
}

export function ThreadSkeleton() {
  return (
    <Page maxWidth={9999} style={{ padding: 14 }}>
      {[['56%', 38, 0], ['40%', 38, 0], ['62%', 58, 1], ['46%', 38, 0], ['34%', 38, 1], ['58%', 58, 1]].map(([w, h, mine], i) => (
        <B key={i} w={w} h={h} r={16} c={mine ? '#e6eefc' : GREY} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', marginBottom: 10 }} />
      ))}
    </Page>
  );
}

export function ProfileSkeleton() {
  return (
    <Shimmer style={{ overflow: 'visible' }}>
      <Card style={{ padding: 18, marginBottom: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}><B w={52} h={52} r={26} /><View style={{ flex: 1, gap: 9 }}><B w="50%" h={17} /><B w="70%" h={11} /></View></View>
        <Stats n={3} /><Stats n={3} />
        {[0, 1, 2].map((i) => <View key={i} style={{ marginTop: 12, gap: 8 }}><B w={80} h={11} /><B h={8} r={4} /></View>)}
      </Card>
      <Card style={{ padding: 18 }}><B w={150} h={15} />{times(3, (i) => <Row key={i} i={i} last={i === 2} />)}</Card>
    </Shimmer>
  );
}

export function DuelDetailSkeleton() {
  return (
    <Shimmer glow={0.1} style={{ flex: 1, backgroundColor: COLORS.page }}>
      <View style={{ backgroundColor: COLORS.jiayou, paddingTop: 28, paddingBottom: 52, alignItems: 'center' }}>
        <B w={84} h={22} r={11} c={ON_BLUE} style={{ marginBottom: 20 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 70 }}>
          {[0, 1].map((i) => <View key={i} style={{ alignItems: 'center', gap: 10 }}><B w={60} h={60} r={30} c={ON_BLUE} /><B w={70} h={12} c={ON_BLUE} /><B w={34} h={24} c={ON_BLUE} /></View>)}
        </View>
      </View>
      <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', padding: 16 }}>
        <Card style={{ paddingHorizontal: 16 }}>{times(6, (i) => <Row key={i} i={i} last={i === 5} avatar={32} />)}</Card>
      </View>
    </Shimmer>
  );
}

// Quiz / duel : barre du haut, progression, mot demandé, zone de réponse.
export function QuizSkeleton() {
  return (
    <Shimmer style={{ flex: 1, backgroundColor: COLORS.page }}>
      <View style={{ height: 47, backgroundColor: '#fff', paddingHorizontal: 16, justifyContent: 'center' }}><B w={64} h={15} /></View>
      <View style={{ width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 22, alignItems: 'center' }}>
        <B h={8} r={4} />
        <B w={190} h={13} style={{ marginTop: 74 }} />
        <B w={150} h={44} r={12} style={{ marginTop: 20 }} />
        <B h={60} r={30} style={{ marginTop: 56 }} />
        <B h={52} r={26} c="#e6eefc" style={{ marginTop: 16 }} />
      </View>
    </Shimmer>
  );
}

export function PackDetailSkeleton() {
  return (
    <Shimmer>
      <B h={84} r={14} c={PALE} />
      <B w="46%" h={19} style={{ marginTop: 18 }} /><B w="62%" h={11} style={{ marginTop: 9 }} /><B w="82%" h={11} style={{ marginTop: 12, marginBottom: 16 }} />
      {times(6, (i) => (
        <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 21 }}><B w={['26%', '20%', '32%'][i % 3]} h={15} /><B w={['38%', '30%', '44%'][i % 3]} h={12} /></View>
      ))}
    </Shimmer>
  );
}

export function CharSkeleton() {
  return (
    <Shimmer>
      <B h={210} r={18} /><B w="54%" h={26} r={8} style={{ marginTop: 18 }} /><B w="34%" h={14} style={{ marginTop: 12 }} /><B h={11} style={{ marginTop: 18, marginBottom: 8 }} />
    </Shimmer>
  );
}

export function DifficultSkeleton() {
  return (
    <Shimmer style={{ overflow: 'visible' }}>
      <Card><CardHead /><View style={{ paddingHorizontal: 16 }}>{times(5, (i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 15 }}><B w={['34%', '28%', '40%'][i % 3]} h={15} /><B w={['30%', '40%', '26%'][i % 3]} h={12} /></View>
      ))}</View></Card>
    </Shimmer>
  );
}

export function TilesSkeleton() {
  return (
    <Shimmer>
      <View style={{ flexDirection: 'row', gap: 10 }}>{[0, 1].map((i) => <B key={i} w={undefined} h={118} r={14} style={{ flex: 1 }} />)}</View>
    </Shimmer>
  );
}
