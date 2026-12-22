import { Image } from 'react-native';
import { COLORS } from '../theme';

// Icône de la monnaie « pied de poule » (remplace l'ancien glyphe ₵, qui faisait
// trop penser à de l'argent réel). Monochrome : se colore via tintColor comme un
// glyphe de texte, donc `color` doit suivre la couleur du texte adjacent. Peut être
// posée inline dans un <Text> (RN accepte une <Image> dimensionnée dans du texte).
const SRC = require('../../assets/feet.png');

export default function Feet({ size = 13, color = COLORS.jiayou, style }) {
  return (
    <Image
      source={SRC}
      resizeMode="contain"
      style={[{ width: size, height: size, tintColor: color }, style]}
    />
  );
}
