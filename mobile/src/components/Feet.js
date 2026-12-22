import { Image } from 'react-native';

// Icône de la monnaie « pied de poule » (remplace l'ancien glyphe ₵, qui faisait
// trop penser à de l'argent réel). Badge couleur autonome (pièce dorée +
// empreinte blanche) : plus de tintColor, il s'affiche identique sur tout fond.
// Peut être posée inline dans un <Text> (RN accepte une <Image> dimensionnée
// dans du texte). L'ancienne prop `color` est ignorée (gardée pour compat).
const SRC = require('../../assets/feet.png');

export default function Feet({ size = 14, style }) {
  return (
    <Image
      source={SRC}
      resizeMode="contain"
      style={[{ width: size, height: size }, style]}
    />
  );
}
