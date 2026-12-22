import { useEffect, useRef, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useFonts, LaBelleAurore_400Regular } from '@expo-google-fonts/la-belle-aurore';
import { Sheet, Text, Button, Spinner } from '../ui';
import WrappedCard from './WrappedCard';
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
  const { width } = useWindowDimensions();
  const cardRef = useRef(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState(false);
  const [fontsLoaded] = useFonts({ LaBelleAurore_400Regular });

  // Largeur de rendu de la carte : au plus 360 pt (→ ~1080 px après pixelRatio),
  // bornée pour tenir dans le drawer sur petit écran.
  const cardW = Math.min(width - 52, 360);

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
              await captureAndShare(cardRef, { dialogTitle: tr('wr_title') });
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

      {loading && (
        <View style={{ paddingVertical: 48, alignItems: 'center' }}><Spinner /></View>
      )}

      {error && !loading && (
        <Text variant="muted" align="center" style={{ paddingVertical: 32 }}>
          {tr('wr_error')}
        </Text>
      )}

      {data && !loading && (
        <View style={{ alignItems: 'center' }}>
          <WrappedCard
            ref={cardRef}
            size={cardW}
            year={data.year}
            name={data.name}
            langLabel={langMeta(data.learning_lang).label}
            daysActive={data.daysActive}
            quizzes={data.quizzes}
            wordsMastered={data.wordsMastered}
            duelsWon={data.duelsWon}
            days={data.days}
            scriptFont={fontsLoaded ? 'LaBelleAurore_400Regular' : undefined}
            t={t}
          />
        </View>
      )}
    </Sheet>
  );
}
