import { Image } from 'react-native';

// Logo de l'app (chat sur rond orange). Source unique : changer le fichier suffit.
export default function AppLogo({ size = 72, style }) {
  return (
    <Image
      source={require('../../assets/logo-cat.png')}
      resizeMode="contain"
      accessibilityLabel="Jiayou"
      style={[{ width: size, height: size }, style]}
    />
  );
}
