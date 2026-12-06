import Svg, { G, Path, Rect } from 'react-native-svg';
import { colors } from '../theme';

/**
 * Icône de l'application (« Œil-lecture »), mêmes tracés que l'icône Android
 * (res/drawable/ic_launcher_foreground.xml), sur son fond arrondi.
 */
export function AppLogo({ size = 32 }: { size?: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 108 108"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Rect
        x={2}
        y={2}
        width={104}
        height={104}
        rx={25}
        fill="#0E1015"
        stroke={colors.border}
        strokeWidth={4}
      />
      <G transform="translate(54 54) scale(0.787) translate(-54 -54)">
        <Path
          d="M22,54 Q54,24 86,54 Q54,84 22,54 Z"
          stroke="#AA5CC3"
          strokeWidth={6}
          strokeLinejoin="round"
          fill="none"
        />
        <Path
          d="M39,54 A15,15 0 1,0 69,54 A15,15 0 1,0 39,54 Z M48.8,45.6 L48.8,62.4 L63,54 Z"
          fill="#AA5CC3"
          fillRule="evenodd"
        />
        <Path d="M72,34 A6,6 0 1,0 84,34 A6,6 0 1,0 72,34 Z" fill="#3DD68C" />
      </G>
    </Svg>
  );
}
