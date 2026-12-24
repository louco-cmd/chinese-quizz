import { useEffect, useRef, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFonts, LaBelleAurore_400Regular } from '@expo-google-fonts/la-belle-aurore';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter/800ExtraBold';
import { Inter_900Black } from '@expo-google-fonts/inter/900Black';
import { useT } from '../i18n';
import { Sheet, Text, Button, Spinner } from '../ui';
import WrappedCard, { WRAPPED_W, WRAPPED_H } from './WrappedCard';
import { langMeta } from '../langs';
import { getWrapped } from '../api';
import { markWrappedShared } from './wrappedConfig';
import { nativeCaptureAvailable, captureAndShare } from './shareImage';

// Drawer "Share your learning of the year" : récupère le récap annuel, affiche la
// carte Wrap Up, et partage le PNG via la feuille native (story). Réutilise l'infra
// OTA-safe shareImage.js. Le bouton de partage reste masqué si le build n'embarque
// pas la capture native (web / ancien binaire).
export default function WrappedShareDrawer({ visible, onClose, onShared, t }) {
  const tr = t || ((k) => k);
  const { lang } = useT();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const cardRef = useRef(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState(false);
  const [fontsLoaded] = useFonts({ LaBelleAurore_400Regular, Inter_600SemiBold, Inter_800ExtraBold, Inter_900Black });

  // Aperçu : la carte ENTIÈRE tient dans le drawer (90 % de l'écran, moins titre, bouton et
  // marges). On la réduit d'un bloc : sa mise en page, elle, ne change jamais.
  const zoom = Math.max(0.3, Math.min(1, (Math.min(width, 440) - 52) / WRAPPED_W, (height * 0.9 - insets.bottom - 232) / WRAPPED_H));

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setLoading(true); setError(false);
    getWrapped()
      .then((d) => { if (alive) setData(d); })
      .catch(() => { if (alive) setError(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [visible]);

  const canShare = nativeCaptureAvailable();
  const ready = !!data && fontsLoaded;

  return (
    <Sheet
      visible={visible}
      onClose={() => { if (!sharing) onClose?.(); }}
      maxWidth={440}
      footer={
        canShare ? (
          <Button
            title={tr('wr_share_btn')}
            icon="share-social"
            loading={sharing}
            disabled={!ready}
            fullWidth
            onPress={async () => {
              setSharing(true);
              await captureAndShare(cardRef, { dialogTitle: tr('wr_title'), pixels: { width: 1080, height: 1920 } });
              setSharing(false);
              if (data?.year != null) { markWrappedShared(data.year); onShared?.(data.year); }
            }}
            style={{ marginTop: 14 }}
          />
        ) : null
      }
    >
      <Text variant="subtitle" weight="800" align="center" style={{ marginTop: 10, marginBottom: 4 }}>
        {tr('wr_title')}
      </Text>
      <Text variant="muted" align="center" style={{ marginBottom: 16 }}>
        {tr('wr_subtitle')}
      </Text>

      {(loading || (data && !fontsLoaded)) && (
        <View style={{ paddingVertical: 48, alignItems: 'center' }}><Spinner /></View>
      )}

      {error && !loading && (
        <Text variant="muted" align="center" style={{ paddingVertical: 32 }}>
          {tr('wr_error')}
        </Text>
      )}

      {ready && !loading && (
        <View style={{ alignSelf: 'center', width: WRAPPED_W * zoom, height: WRAPPED_H * zoom, borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: '#e6ebf5' }}>
          <View style={{ width: WRAPPED_W, height: WRAPPED_H, transform: [{ translateX: (WRAPPED_W * (zoom - 1)) / 2 }, { translateY: (WRAPPED_H * (zoom - 1)) / 2 }, { scale: zoom }] }}>
          <WrappedCard
            ref={cardRef}
            year={data.year}
            name={data.name}
            lang={lang}
            learningLang={data.learning_lang}
            langLabel={langMeta(data.learning_lang).label}
            daysActive={data.daysActive}
            quizzes={data.quizzes}
            wordsMastered={data.wordsMastered}
            duelsWon={data.duelsWon}
            days={data.days}
            t={t}
          />
          </View>
        </View>
      )}
    </Sheet>
  );
}
