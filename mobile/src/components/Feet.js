import { Image } from 'react-native';

// Icône de la monnaie « pied de poule » (remplace l'ancien glyphe ₵, qui faisait
// trop penser à de l'argent réel). Badge couleur autonome (pièce dorée +
// empreinte blanche) : plus de tintColor, il s'affiche identique sur tout fond.
// Posée inline dans un <Text>, une <Image> s'aligne par son BAS sur la ligne de
// base du texte → le badge carré paraît trop haut. On le descend d'un petit
// translateY (~12% de sa taille) pour qu'il soit centré optiquement sur les
// chiffres. Les usages hors-texte (flex row) peuvent annuler ce décalage en
// passant `style={{ transform: [{ translateY: 0 }] }}`. L'ancienne prop `color`
// est ignorée (gardée pour compat).
const SRC = require('../../assets/feet.png');

export default function Feet({ size = 14, style }) {
  return (
    <Image
      source={SRC}
      resizeMode="contain"
      style={[{ width: size, height: size, transform: [{ translateY: Math.round(size * 0.12) }] }, style]}
    />
  );
}
