import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from '../theme/tokens';

/**
 * Jeu d'icônes minimal, tracés repris de Lucide (le set utilisé par la version
 * web). Embarquer les quelques tracés nécessaires évite une dépendance de plus
 * pour la quinzaine d'icônes utilisées.
 */
export type IconName =
  | 'search'
  | 'mapPin'
  | 'heart'
  | 'lock'
  | 'crown'
  | 'star'
  | 'chevronRight'
  | 'chevronLeft'
  | 'home'
  | 'video'
  | 'close'
  | 'check'
  | 'message'
  | 'phone'
  | 'mail'
  | 'sliders'
  | 'calendar'
  | 'bell'
  | 'pencil'
  | 'user';

interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  filled?: boolean;
}

export function Icon({
  name,
  size = 20,
  color = colors.text,
  filled = false,
}: IconProps) {
  const stroke = color;
  const fill = filled ? color : 'none';
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    stroke,
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };

  switch (name) {
    case 'search':
      return (
        <Svg {...common}>
          <Circle cx="11" cy="11" r="8" />
          <Path d="m21 21-4.3-4.3" />
        </Svg>
      );
    case 'mapPin':
      return (
        <Svg {...common}>
          <Path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />
          <Circle cx="12" cy="10" r="3" />
        </Svg>
      );
    case 'heart':
      return (
        <Svg {...common} fill={fill}>
          <Path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
        </Svg>
      );
    case 'lock':
      return (
        <Svg {...common}>
          <Path d="M7 11V7a5 5 0 0 1 10 0v4" />
          <Path d="M5 11h14v10H5z" />
        </Svg>
      );
    case 'crown':
      return (
        <Svg {...common} fill={fill}>
          <Path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z" />
          <Path d="M5 21h14" />
        </Svg>
      );
    case 'star':
      return (
        <Svg {...common} fill={fill}>
          <Path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z" />
        </Svg>
      );
    case 'chevronRight':
      return (
        <Svg {...common}>
          <Path d="m9 18 6-6-6-6" />
        </Svg>
      );
    case 'chevronLeft':
      return (
        <Svg {...common}>
          <Path d="m15 18-6-6 6-6" />
        </Svg>
      );
    case 'home':
      return (
        <Svg {...common}>
          <Path d="M3 9.5 12 2l9 7.5V20a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          <Path d="M9 22V12h6v10" />
        </Svg>
      );
    case 'video':
      return (
        <Svg {...common}>
          <Path d="m22 8-6 4 6 4V8Z" />
          <Rect x="2" y="6" width="14" height="12" rx="2" />
        </Svg>
      );
    case 'bell':
      return (
        <Svg {...common} fill={fill}>
          <Path d="M10.268 21a2 2 0 0 0 3.464 0" />
          <Path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />
        </Svg>
      );
    case 'close':
      return (
        <Svg {...common}>
          <Path d="M18 6 6 18" />
          <Path d="m6 6 12 12" />
        </Svg>
      );
    case 'check':
      return (
        <Svg {...common}>
          <Circle cx="12" cy="12" r="10" />
          <Path d="m9 12 2 2 4-4" />
        </Svg>
      );
    case 'message':
      return (
        <Svg {...common}>
          <Path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z" />
        </Svg>
      );
    case 'phone':
      return (
        <Svg {...common}>
          <Path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384" />
        </Svg>
      );
    case 'mail':
      return (
        <Svg {...common}>
          <Path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" />
          <Path d="M2 5h20v14H2z" />
        </Svg>
      );
    case 'sliders':
      return (
        <Svg {...common}>
          <Path d="M10 5H3M21 5h-7M6 5v-.01M6 5v.01" />
          <Path d="M14 12H3M21 12h-3M18 12v-.01M18 12v.01" />
          <Path d="M10 19H3M21 19h-7M6 19v-.01M6 19v.01" />
        </Svg>
      );
    case 'calendar':
      return (
        <Svg {...common}>
          <Path d="M8 2v4M16 2v4" />
          <Rect x="3" y="4" width="18" height="18" rx="2" />
          <Path d="M3 10h18" />
        </Svg>
      );
    case 'pencil':
      return (
        <Svg {...common}>
          <Path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
          <Path d="m15 5 4 4" />
        </Svg>
      );
    case 'user':
      return (
        <Svg {...common}>
          <Path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
          <Circle cx="12" cy="7" r="4" />
        </Svg>
      );
    default:
      return null;
  }
}
