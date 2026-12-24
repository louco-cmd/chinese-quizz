import { forwardRef } from 'react';
import { View, Text, Image } from 'react-native';

const LOGO = require('../../assets/logo-jiayou.png');
const BG = require('../../assets/wrapped-bg.jpg'); // halos bleu/orange du Figma, tramés pour éviter les bandes

// ─────────────────────────────────────────────────────────────────────────────
//  Carte « Wrap Up » : la story Instagram (Figma 185:1303).
//
//  Tout est posé en ABSOLU dans le repère de la maquette (1080×1920), avec une police
//  embarquée et sans agrandissement système : le rendu est le même sur tous les écrans.
//  Ne rien remettre en flux : c'est ce qui faisait déborder la carte.
//
//  Zones recouvertes par Instagram : ~250 px en haut (profil) et en bas (réponse).
//  Tout le contenu tient donc entre SAFE_TOP et SAFE_BOTTOM.
// ─────────────────────────────────────────────────────────────────────────────
export const WRAPPED_W = 360; // taille de rendu ; l'export est en 1080×1920
export const WRAPPED_H = 640;
const s = WRAPPED_W / 1080;
const SAFE_TOP = 254;
const SAFE_BOTTOM = 1666;
const PAD = 86;
const INNER = 1080 - 2 * PAD;

const HEAT = ['#e7effc', '#bfd7fa', '#8cbaff', '#4b8ef1', '#197bf3'];
const level = (n) => (n <= 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 6 ? 3 : 4);

// Une ligne par mois, une case par jour : hauteur constante quelle que soit la date.
const MONTH_W = 44;
const STEP = (INNER - MONTH_W) / 31;
const CELL = STEP - 5.4;
const MONTHS = { en: 'JFMAMJJASOND', fr: 'JFMAMJJASOND' };

const LANGS = {
  fr: { zh: 'Chinois', en: 'Anglais', fr: 'Français', es: 'Espagnol', de: 'Allemand', it: 'Italien', pt: 'Portugais', ja: 'Japonais', ko: 'Coréen', ru: 'Russe' },
  zh: { zh: '中文', en: '英语', fr: '法语', es: '西班牙语', de: '德语', it: '意大利语', pt: '葡萄牙语', ja: '日语', ko: '韩语', ru: '俄语' },
};

// Bloc posé aux coordonnées de la maquette.
const at = (left, top, width, height) => ({ position: 'absolute', left: left * s, top: top * s, width: width * s, height: height * s });

// Texte aux cotes de la maquette ; rétrécit plutôt que de déborder.
function T({ size, line, weight, color, spacing = 0, style, children }) {
  return (
    <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}
      style={[{ fontFamily: weight, fontSize: size * s, lineHeight: line * s, letterSpacing: spacing * s, color, includeFontPadding: false }, style]}>
      {children}
    </Text>
  );
}

// « Wrap Up » manuscrit à liseré blanc (pas de contour de texte en RN : copies décalées).
function Script({ text }) {
  const r = 7;
  const around = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6) * r, Math.sin((i * Math.PI) / 6) * r]);
  // Ligne haute : iOS rogne les hampes de la cursive si elle colle à la taille du texte.
  const base = { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontFamily: 'LaBelleAurore_400Regular', fontSize: 250 * s, lineHeight: 380 * s, letterSpacing: -3 * s, includeFontPadding: false };
  return (
    <View style={at(0, 335, 1080, 380)}>
      {around.map(([x, y], i) => <Text key={i} allowFontScaling={false} numberOfLines={1} style={[base, { color: '#fff', transform: [{ translateX: x * s }, { translateY: y * s }] }]}>{text}</Text>)}
      <Text allowFontScaling={false} numberOfLines={1} style={[base, { color: '#197af4' }]}>{text}</Text>
    </View>
  );
}

function YearGrid({ year, days, months }) {
  const count = {};
  (days || []).forEach((d) => { count[d.date] = d.count; });
  const iso = (m, d) => `${year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return Array.from({ length: 12 }, (_, m) => {
    const n = new Date(year, m + 1, 0).getDate();
    return (
      <View key={m} style={at(0, m * STEP, INNER, CELL)}>
        <T size={19} line={CELL} weight="Inter_800ExtraBold" color="#8194b9" style={{ position: 'absolute', left: 0, top: 0, width: MONTH_W * s }}>{months[m]}</T>
        {Array.from({ length: n }, (__, d) => (
          <View key={d} style={{ position: 'absolute', left: (MONTH_W + d * STEP) * s, top: 0, width: CELL * s, height: CELL * s, borderRadius: 5 * s, backgroundColor: HEAT[level(count[iso(m, d + 1)] || 0)] }} />
        ))}
      </View>
    );
  });
}

const CARD_W = (INNER - 36) / 2;
const CARD_H = 198;
function Stat({ col, row, icon, value, label }) {
  return (
    <View style={[at(PAD + col * (CARD_W + 36), 1160 + row * (CARD_H + 28), CARD_W, CARD_H), {
      backgroundColor: '#fff', borderWidth: 2 * s, borderColor: '#e0eafc', borderRadius: 30 * s, paddingLeft: 32 * s, paddingRight: 24 * s, justifyContent: 'center',
      shadowColor: '#000', shadowOffset: { width: 0, height: 4 * s }, shadowOpacity: 0.1, shadowRadius: 12 * s,
    }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T size={79} line={92} weight="Inter_900Black" spacing={-2} color="#142147" style={{ flexShrink: 1 }}>{value}</T>
        <Text allowFontScaling={false} style={{ fontSize: 48 * s, lineHeight: 64 * s }}>{icon}</Text>
      </View>
      <T size={31} line={42} weight="Inter_600SemiBold" color="#6d7da0">{label}</T>
    </View>
  );
}

const WrappedCard = forwardRef(function WrappedCard(
  { year, name = '', lang = 'en', learningLang = 'zh', langLabel = '', daysActive = 0, quizzes = 0, wordsMastered = 0, duelsWon = 0, days = [], t }, ref,
) {
  const tr = t || ((k) => k);
  const months = lang === 'zh' ? Array.from({ length: 12 }, (_, i) => String(i + 1)) : (MONTHS[lang] || MONTHS.en).split('');
  const title = tr('wr_heatmap_title').replace('{year}', String(year)).replace('{lang}', LANGS[lang]?.[learningLang] || langLabel).replace(/\s+/g, ' ').trim();
  return (
    <View ref={ref} collapsable={false} style={{ width: WRAPPED_W, height: WRAPPED_H, backgroundColor: '#fff', overflow: 'hidden' }}>
      <Image source={BG} fadeDuration={0} style={{ position: 'absolute', left: 0, top: 0, width: WRAPPED_W, height: WRAPPED_H }} />

      {/* Logo + prénom */}
      <View style={[at(PAD, SAFE_TOP, INNER, 72), { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24 * s }]}>
        <Image source={LOGO} fadeDuration={0} style={{ width: 70 * s, height: 70 * s }} />
        {name ? <T size={56} line={72} weight="Inter_900Black" spacing={6} color="#2a3c51" style={{ flexShrink: 1 }}>{name}</T> : null}
      </View>

      {/* Année, chevauchée par « Wrap Up » */}
      <View style={at(0, 330, 1080, 270)}>
        <T size={240} line={270} weight="Inter_900Black" spacing={-10} color="#1c3785" style={{ textAlign: 'center' }}>{year}</T>
      </View>
      <Script text={tr('wr_wrap_up')} />

      {/* L'année en cases */}
      <View style={[at(PAD, 716, INNER, 50), { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 20 * s }]}>
        <T size={46} line={50} weight="Inter_800ExtraBold" color="#25365e" style={{ flexShrink: 1 }}>{title}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * s }}>
          <T size={21.6} line={28} weight="Inter_800ExtraBold" color="#8194b9">{tr('wr_less')}</T>
          {[1, 2, 3, 4].map((l) => <View key={l} style={{ width: 26 * s, height: 26 * s, borderRadius: 6.8 * s, backgroundColor: HEAT[l] }} />)}
          <T size={21.6} line={28} weight="Inter_800ExtraBold" color="#8194b9">{tr('wr_more')}</T>
        </View>
      </View>
      <View style={at(PAD, 788, INNER, 12 * STEP)}><YearGrid year={year} days={days} months={months} /></View>

      <Stat col={0} row={0} icon="🔥" value={daysActive} label={tr('wr_stat_days')} />
      <Stat col={1} row={0} icon="✅" value={quizzes} label={tr('wr_stat_quizzes')} />
      <Stat col={0} row={1} icon="📚" value={wordsMastered} label={tr('wr_stat_words')} />
      <Stat col={1} row={1} icon="⚔️" value={duelsWon} label={tr('wr_stat_duels')} />

      <View style={at(PAD, SAFE_BOTTOM - 36, INNER, 36)}>
        <T size={28} line={36} weight="Inter_800ExtraBold" color="#8194b9" style={{ textAlign: 'center' }}>app.jiayou.fr</T>
      </View>
    </View>
  );
});

export default WrappedCard;
