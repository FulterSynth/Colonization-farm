import type { SVGProps } from 'react';
import type { CropId } from '../game/types';

export function TitleCrestSvg({ className = '' }: { className?: string }) {
  // Chunky cartoon logo: gradient-filled words with a thick outline, a tilt and a ribbon subtitle
  const outline = { stroke: '#3b1d06', strokeWidth: 12, strokeLinejoin: 'round' as const, paintOrder: 'stroke' };
  return (
    <svg
      viewBox="0 0 460 230"
      className={className}
      role="img"
      aria-label="Острів Колоністів"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="logoSun" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff7a8" />
          <stop offset="55%" stopColor="#ffc62e" />
          <stop offset="100%" stopColor="#f08a0c" />
        </linearGradient>
        <linearGradient id="logoLeaf" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#d9ff9a" />
          <stop offset="55%" stopColor="#6fd12a" />
          <stop offset="100%" stopColor="#2e8f0c" />
        </linearGradient>
        <linearGradient id="logoRibbon" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ff7a5a" />
          <stop offset="100%" stopColor="#b42412" />
        </linearGradient>
      </defs>

      {/* palm leaves peeking behind the first word */}
      <g transform="translate(70 62) rotate(-18)">
        <path d="M0 0 C-30 -30 -62 -26 -78 -6 C-52 -18 -26 -12 0 0 Z" fill="url(#logoLeaf)" stroke="#3b1d06" strokeWidth="4" />
        <path d="M0 0 C-12 -40 -2 -66 22 -74 C6 -52 4 -28 0 0 Z" fill="url(#logoLeaf)" stroke="#3b1d06" strokeWidth="4" />
        <path d="M0 0 C26 -28 58 -26 72 -8 C46 -16 24 -10 0 0 Z" fill="url(#logoLeaf)" stroke="#3b1d06" strokeWidth="4" />
      </g>

      <g transform="rotate(-4 230 70)">
        <text x="232" y="86" textAnchor="middle" fontFamily="'Rubik', sans-serif" fontWeight="900" fontSize="64" fill="url(#logoSun)" {...outline}>
          ОСТРІВ
        </text>
      </g>
      <g transform="rotate(2 230 150)">
        <text x="230" y="160" textAnchor="middle" fontFamily="'Rubik', sans-serif" fontWeight="900" fontSize="66" fill="url(#logoLeaf)" {...outline}>
          КОЛОНІСТІВ
        </text>
      </g>

      {/* ribbon subtitle */}
      <path d="M96 182 L72 196 L96 210 L104 198 Z" fill="#8e1a0a" stroke="#4f0b03" strokeWidth="4" strokeLinejoin="round" />
      <path d="M364 182 L388 196 L364 210 L356 198 Z" fill="#8e1a0a" stroke="#4f0b03" strokeWidth="4" strokeLinejoin="round" />
      <rect x="98" y="176" width="264" height="32" rx="9" fill="url(#logoRibbon)" stroke="#4f0b03" strokeWidth="4" />
      <text x="230" y="199" textAnchor="middle" fontFamily="'Rubik', sans-serif" fontWeight="900" fontSize="17" letterSpacing="2" fill="#fffdf3" stroke="#4f0b03" strokeWidth="4" paintOrder="stroke">
        КОЛОНІАЛЬНА ФЕРМА
      </text>
    </svg>
  );
}

export function CoinIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 28 28" fill="none" aria-hidden="true" {...props}>
      <circle cx="14" cy="14" r="12" fill="#b56a0e" stroke="#2c1606" strokeWidth="2" />
      <circle cx="14" cy="14" r="9.2" fill="#ffd242" />
      <path d="M9.5 10C11.2 8 16.5 8 18.2 10" stroke="#fff8d6" strokeWidth="2" strokeLinecap="round" />
      <circle cx="14" cy="14" r="4" fill="#e09419" stroke="#995809" strokeWidth="1.2" />
    </svg>
  );
}

export function RubyIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 28 28" fill="none" aria-hidden="true" {...props}>
      <polygon points="8,4 20,4 25,11 14,25 3,11" fill="#e02a60" stroke="#2b1218" strokeWidth="2" strokeLinejoin="round" />
      <polygon points="8,4 20,4 17.5,11 10.5,11" fill="#ff8db2" />
      <polygon points="10.5,11 17.5,11 14,25" fill="#ab1845" />
    </svg>
  );
}

export function WoodIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <rect x="3" y="8" width="18" height="8" rx="3" fill="#9c6230" stroke="#241407" strokeWidth="1.8" />
      <ellipse cx="18.5" cy="12" rx="2.5" ry="3.8" fill="#dfb079" stroke="#241407" strokeWidth="1.5" />
      <path d="M6 11H13" stroke="#633a18" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function StoneIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <polygon points="5,18 3,11 9,5 17,6 21,13 18,19" fill="#9aa5ad" stroke="#241407" strokeWidth="1.8" strokeLinejoin="round" />
      <polygon points="9,5 17,6 13,12 6,11" fill="#c7d0d6" />
    </svg>
  );
}

export function TropicalWoodIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <rect x="3" y="8" width="18" height="8" rx="3" fill="#d48c44" stroke="#241407" strokeWidth="1.8" />
      <path d="M7 8.5 V15.5 M11.5 8.5 V15.5 M15.5 8.5 V15.5" stroke="#7d4719" strokeWidth="1.5" />
      <ellipse cx="18.5" cy="12" rx="2.4" ry="3.7" fill="#f2c785" stroke="#241407" strokeWidth="1.4" />
    </svg>
  );
}

export function TropicalLeafIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path
        d="M4 19 C5 10, 12 4, 20 5 C19 13, 13 19, 4 19 Z"
        fill="#4bc938"
        stroke="#163b12"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M5 18 L18 6.5 M10 13.5 L8 9.5 M14 10.5 L12 7 M12 12 L16 13" stroke="#1e5c16" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function WheatIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M6 20 L18 5" stroke="#b87e16" strokeWidth="2.1" strokeLinecap="round" />
      <ellipse cx="11" cy="14" rx="2.2" ry="3.6" transform="rotate(-35 11 14)" fill="#f7cb4d" stroke="#4d2f07" strokeWidth="1.3" />
      <ellipse cx="14.5" cy="9.8" rx="2.2" ry="3.6" transform="rotate(-35 14.5 9.8)" fill="#ffe073" stroke="#4d2f07" strokeWidth="1.3" />
      <ellipse cx="15.2" cy="14.2" rx="2.1" ry="3.4" transform="rotate(32 15.2 14.2)" fill="#e8b235" stroke="#4d2f07" strokeWidth="1.3" />
    </svg>
  );
}

/** Oversized tilted golden 5-point level star matching Vizor's top nameplate */
export function GoldenLevelStarIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <defs>
        <linearGradient id="vizorStarGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff39e" />
          <stop offset="50%" stopColor="#ffca28" />
          <stop offset="100%" stopColor="#d9820b" />
        </linearGradient>
      </defs>
      <polygon
        points="24,3 30.2,16.2 44.5,18 34,27.8 36.8,42.2 24,35 11.2,42.2 14,27.8 3.5,18 17.8,16.2"
        fill="url(#vizorStarGold)"
        stroke="#4f2907"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <polygon
        points="24,7.5 28.5,17.2 38.5,18.5 31.2,25.5 24,22"
        fill="#fff8c4"
        fillOpacity="0.65"
      />
    </svg>
  );
}

/** Bottom-left Vizor Globe Map icon */
export function GlobeMapIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 56 56" fill="none" aria-hidden="true" {...props}>
      <defs>
        <radialGradient id="globeSea" cx="38%" cy="32%" r="65%">
          <stop offset="0%" stopColor="#6be0ff" />
          <stop offset="60%" stopColor="#2692d6" />
          <stop offset="100%" stopColor="#124e82" />
        </radialGradient>
      </defs>
      <circle cx="28" cy="28" r="23" fill="url(#globeSea)" stroke="#2b1b0e" strokeWidth="2.8" />
      <path
        d="M14 20 C19 14, 28 15, 29 22 C30 27, 22 30, 17 28 Z"
        fill="#69c93c"
        stroke="#275c14"
        strokeWidth="1.6"
      />
      <path
        d="M32 25 C38 23, 45 28, 43 36 C40 42, 31 41, 29 35 C28 31, 29 27, 32 25 Z"
        fill="#76d444"
        stroke="#275c14"
        strokeWidth="1.6"
      />
      <path
        d="M17 36 C21 35, 25 39, 23 44 C19 45, 14 41, 17 36 Z"
        fill="#8ad94e"
        stroke="#275c14"
        strokeWidth="1.4"
      />
      <ellipse cx="21" cy="16" rx="8" ry="4" transform="rotate(-24 21 16)" fill="#ffffff" fillOpacity="0.32" />
    </svg>
  );
}

/** Bottom-left Vizor Recipe Book icon */
export function RecipeBookIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 56 56" fill="none" aria-hidden="true" {...props}>
      <path
        d="M12 12 L34 6 L46 16 L46 44 L24 50 L12 40 Z"
        fill="#3b89d9"
        stroke="#21160e"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M12 12 L24 22 L46 16 L46 44 L24 50 L12 40 Z"
        fill="#2c6eb5"
        stroke="#21160e"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path d="M16 14 L34 9 L42 16 L24 21 Z" fill="#fff6df" stroke="#7a5e3c" strokeWidth="1.4" />
      <rect x="26" y="23" width="16" height="19" rx="2" fill="#f7ebd0" stroke="#47331d" strokeWidth="1.5" />
      {/* Utensil fork silhouette on cover */}
      <path d="M34 27 V38 M31.5 27 V31.5 C31.5 33 36.5 33 36.5 31.5 V27" stroke="#6e4722" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/** Bottom-left GitHub ZIP Archive Crate icon */
export function ZipArchiveIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 56 56" fill="none" aria-hidden="true" {...props}>
      <rect x="9" y="13" width="38" height="32" rx="6" fill="#c77a28" stroke="#291709" strokeWidth="2.6" />
      <rect x="9" y="13" width="38" height="12" rx="5" fill="#e69e3e" stroke="#291709" strokeWidth="2.4" />
      <rect x="24" y="19" width="8" height="11" rx="2" fill="#ffe484" stroke="#4a280a" strokeWidth="2" />
      <path d="M28 33 V41 M24 38 L28 42 L32 38" stroke="#fff7df" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Shovel emblem protruding atop Vizor's carved stone РИНОК button */
export function ShovelMarketIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 36 36" fill="none" aria-hidden="true" {...props}>
      <path
        d="M25 8 L17 16"
        stroke="#7a4c22"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M23 6 L29 12"
        stroke="#523114"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M18.5 14.5 L21.5 17.5 L15 26 C12.5 28.5 9.5 28.5 8 27 C6.5 25.5 6.5 22.5 9 20 Z"
        fill="#dce5ea"
        stroke="#273136"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Golden pointer/crate emblem protruding atop Vizor's carved stone СКЛАД button */
export function StorageArrowIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 36 36" fill="none" aria-hidden="true" {...props}>
      <path
        d="M11 10 L27 15.5 L20.5 19.5 L25.5 24.5 L21.5 28.5 L16.5 23.5 L12.5 29 Z"
        fill="#ffd646"
        stroke="#362107"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M13.5 13 L23 16.2" stroke="#fff7c4" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** Crisp illustrated icon for Wheat seed orb */
export function CropSeedSvg({ cropId: _cropId, className = 'w-8 h-8' }: { cropId: CropId; className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <path d="M11 29 L25 9" stroke="#c98f22" strokeWidth="2.4" strokeLinecap="round" />
      <ellipse cx="17" cy="20" rx="3" ry="5" transform="rotate(-35 17 20)" fill="#f7cb4d" stroke="#593a0b" strokeWidth="1.5" />
      <ellipse cx="21" cy="15" rx="3" ry="5" transform="rotate(-35 21 15)" fill="#ffe073" stroke="#593a0b" strokeWidth="1.5" />
      <ellipse cx="15" cy="15" rx="3" ry="5" transform="rotate(20 15 15)" fill="#f0bd3e" stroke="#593a0b" strokeWidth="1.5" />
      <ellipse cx="23" cy="21" rx="3" ry="5" transform="rotate(35 23 21)" fill="#e8b235" stroke="#593a0b" strokeWidth="1.5" />
    </svg>
  );
}

export function ColonistAvatarSvg(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" {...props}>
      <defs>
        <radialGradient id="avatarSky" cx="50%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#8ed4f0" />
          <stop offset="100%" stopColor="#1e6b8a" />
        </radialGradient>
        <linearGradient id="avatarBrass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffe599" />
          <stop offset="55%" stopColor="#d9942a" />
          <stop offset="100%" stopColor="#7c470c" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="29" fill="url(#avatarSky)" stroke="url(#avatarBrass)" strokeWidth="4" />
      <path d="M12 56 C14 44 22 41 32 41 C42 41 50 44 52 56 Z" fill="#24587e" stroke="#162e42" strokeWidth="2" />
      <path d="M27 42 L32 51 L37 42" fill="#f2e4c9" />
      <circle cx="32" cy="31" r="11.5" fill="#f3c69f" stroke="#5c391e" strokeWidth="1.6" />
      <circle cx="28" cy="30" r="1.6" fill="#2b1b10" />
      <circle cx="36" cy="30" r="1.6" fill="#2b1b10" />
      <path d="M28.5 35.5 Q32 38.5 35.5 35.5" stroke="#5c391e" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      <path d="M15 24 Q32 16 49 24 L45 27 Q32 23 19 27 Z" fill="#4a2e18" stroke="#24140a" strokeWidth="1.6" />
      <path d="M21 22 Q32 11 43 22 Z" fill="#5e3a1f" stroke="#24140a" strokeWidth="1.6" />
      <circle cx="32" cy="19.5" r="2.6" fill="#ffe07d" stroke="#7c470c" strokeWidth="1" />
    </svg>
  );
}

/** Vizor Icon-Only Tool 1: Shovel digging rich earth ("Вскопка землі") */
export function ToolDigShovelIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" {...props}>
      {/* Sculpted tilled soil mound */}
      <path
        d="M6 31 C9 25.5, 17 24.5, 22 27.5 C26 26, 32 27.5, 34 31.5 C34 33.5, 28 35, 20 35 C12 35, 6 33.5, 6 31 Z"
        fill="#7d4c24"
        stroke="#2b1708"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M11 31.5 C15 29.5, 22 29.8, 28 31.8" stroke="#4f2d12" strokeWidth="1.6" strokeLinecap="round" />
      {/* Wooden shovel handle & T-grip */}
      <path d="M30 8 L19 19" stroke="#d99a4e" strokeWidth="4.2" strokeLinecap="round" />
      <path d="M30 8 L19 19" stroke="#47280d" strokeWidth="4.2" strokeLinecap="round" strokeOpacity="0.28" />
      <path d="M26.5 5.5 L33.5 12.5" stroke="#995b22" strokeWidth="4" strokeLinecap="round" />
      <path d="M26.5 5.5 L33.5 12.5" stroke="#ffe0a6" strokeWidth="1.2" strokeLinecap="round" />
      {/* Steel spade blade plunging into the soil */}
      <path
        d="M17.5 15.5 L23 21 L16.2 29.2 C14.2 31.2, 11.4 31, 10.2 29.8 C9 28.6, 8.8 25.8, 10.8 23.8 Z"
        fill="#dce7ed"
        stroke="#232f38"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M14.5 22 L19.5 17" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/** Vizor Icon-Only Tool 2: 4-Way Golden/Cyan Move Arrows ("Перемістити") */
export function ToolMoveArrowsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" {...props}>
      <path
        d="M20 5 L26 12 H22.5 V17.5 H28 V14 L35 20 L28 26 V22.5 H22.5 V28 H26 L20 35 L14 28 H17.5 V22.5 H12 V26 L5 20 L12 14 V17.5 H17.5 V12 H14 Z"
        fill="#62e0ff"
        stroke="#133a4f"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M20 7.5 L23.5 11.5 H20.8 V19.2 H19.2 V11.5 H16.5 Z"
        fill="#d9f8ff"
      />
      <circle cx="20" cy="20" r="2.6" fill="#fff7cc" stroke="#133a4f" strokeWidth="1.4" />
    </svg>
  );
}

/** Vizor Icon-Only Tool 3: Golden Coin Stack Sale Emblem ("Продати") */
export function ToolSellCoinsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" {...props}>
      {/* Back coin */}
      <circle cx="15.5" cy="18" r="10.5" fill="#d98714" stroke="#361c05" strokeWidth="2.2" />
      <circle cx="15.5" cy="18" r="7.5" fill="#ffcf42" />
      {/* Front embossed coin */}
      <circle cx="23.5" cy="22.5" r="11" fill="#c9780e" stroke="#361c05" strokeWidth="2.3" />
      <circle cx="23.5" cy="22.5" r="8.2" fill="#ffe05c" />
      <path d="M18.5 18.2 C20.5 16.2, 26.2 16.2, 28.2 18.2" stroke="#fff9d9" strokeWidth="2" strokeLinecap="round" />
      {/* Coin center star/emblem */}
      <path
        d="M23.5 17.5 L24.9 20.6 L28.2 21 L25.7 23.2 L26.4 26.5 L23.5 24.8 L20.6 26.5 L21.3 23.2 L18.8 21 L22.1 20.6 Z"
        fill="#cf7a0a"
      />
    </svg>
  );
}

/** Vizor Icon-Only Tool 4: Wooden Warehouse Crate with Store-Down Arrow ("На склад") */
export function ToolStoreCrateIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" {...props}>
      {/* Wooden shipping crate */}
      <rect x="7" y="17" width="26" height="17" rx="3.5" fill="#b8712c" stroke="#2c1708" strokeWidth="2.3" />
      <path d="M7 22.5 H33 M14 22.5 V34 M26 22.5 V34" stroke="#593212" strokeWidth="2" />
      <rect x="7" y="17" width="26" height="5.5" rx="2" fill="#e09c48" stroke="#2c1708" strokeWidth="2.2" />
      {/* Bold golden downward arrow indicating pack-to-storage */}
      <path
        d="M20 4.5 V16 M13.5 11.5 L20 18.5 L26.5 11.5"
        stroke="#2c1708"
        strokeWidth="6.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M20 5 V16 M14 11.8 L20 18 L26 11.8"
        stroke="#ffe46b"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Blue "XP" star used for flying experience rewards */
export function XpStarIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <defs>
        <linearGradient id="xpStarBlue" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#c9f4ff" />
          <stop offset="50%" stopColor="#3fb8f5" />
          <stop offset="100%" stopColor="#1670c2" />
        </linearGradient>
      </defs>
      <polygon
        points="24,3 30.2,16.2 44.5,18 34,27.8 36.8,42.2 24,35 11.2,42.2 14,27.8 3.5,18 17.8,16.2"
        fill="url(#xpStarBlue)"
        stroke="#0b3a66"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <text
        x="24"
        y="30"
        textAnchor="middle"
        fontFamily="'Rubik', sans-serif"
        fontWeight="900"
        fontSize="12"
        fill="#ffffff"
        stroke="#0b3a66"
        strokeWidth="2.4"
        paintOrder="stroke"
      >
        XP
      </text>
    </svg>
  );
}

/** Speaker icon for the sound toggle */
export function SpeakerIcon({ muted, ...props }: SVGProps<SVGSVGElement> & { muted: boolean }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" {...props}>
      <path
        d="M5 12 H10 L17 6 V26 L10 20 H5 Z"
        fill="#fff3c9"
        stroke="#4a2508"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      {muted ? (
        <path d="M21 12 L28 20 M28 12 L21 20" stroke="#e43c22" strokeWidth="3.2" strokeLinecap="round" />
      ) : (
        <>
          <path d="M21 12.5 C23 14.5 23 17.5 21 19.5" stroke="#4a2508" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M24.5 9.5 C28.5 13.5 28.5 18.5 24.5 22.5" stroke="#4a2508" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

/** Striped-awning market stall for the big "Ринок" HUD button */
export function MarketStallIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" {...props}>
      <rect x="12" y="30" width="40" height="24" rx="3" fill="#c7833a" stroke="#3b1d06" strokeWidth="3" />
      <rect x="18" y="36" width="12" height="18" rx="2" fill="#8a4f1c" stroke="#3b1d06" strokeWidth="2.4" />
      <rect x="34" y="36" width="13" height="9" rx="2" fill="#bfeaff" stroke="#3b1d06" strokeWidth="2.4" />
      <path d="M8 18 L14 8 H50 L56 18 Z" fill="#fff6e2" stroke="#3b1d06" strokeWidth="3" strokeLinejoin="round" />
      <path
        d="M8 18 H56 V22 C56 26 50.7 26 50.7 22 C50.7 26 45.3 26 45.3 22 C45.3 26 40 26 40 22 C40 26 34.7 26 34.7 22 C34.7 26 29.3 26 29.3 22 C29.3 26 24 26 24 22 C24 26 18.7 26 18.7 22 C18.7 26 13.3 26 13.3 22 C13.3 26 8 26 8 22 Z"
        fill="#f2452e"
        stroke="#3b1d06"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path d="M20 8 L18.7 18 M30 8 L29.3 18 M40 8 L40 18 M48 8 L50.7 18" stroke="#f2452e" strokeWidth="4" />
      <path d="M8 18 L14 8 H50 L56 18 Z" fill="none" stroke="#3b1d06" strokeWidth="3" strokeLinejoin="round" />
      <circle cx="40" cy="49.5" r="3.2" fill="#ffd242" stroke="#3b1d06" strokeWidth="1.8" />
      <circle cx="46" cy="50.5" r="2.6" fill="#55c41a" stroke="#3b1d06" strokeWidth="1.6" />
    </svg>
  );
}

/** Wooden barn for the big "Склад" HUD button */
export function BarnIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" {...props}>
      <path d="M8 28 L32 9 L56 28 V55 H8 Z" fill="#e0532f" stroke="#3b1d06" strokeWidth="3" strokeLinejoin="round" />
      <path d="M4 30 L32 7 L60 30" stroke="#3b1d06" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 30 L32 7 L60 30" stroke="#fff3c9" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="20" y="33" width="24" height="22" fill="#fff3c9" stroke="#3b1d06" strokeWidth="2.8" />
      <path d="M20 33 L44 55 M44 33 L20 55" stroke="#c7833a" strokeWidth="3" />
      <rect x="20" y="33" width="24" height="22" fill="none" stroke="#3b1d06" strokeWidth="2.8" />
      <circle cx="32" cy="22" r="4.2" fill="#fff3c9" stroke="#3b1d06" strokeWidth="2.4" />
    </svg>
  );
}

/** Golden cup for the "Лідери" HUD button */
export function TrophyIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" {...props}>
      <path
        d="M18 14 C6 14 6 32 22 33 M46 14 C58 14 58 32 42 33"
        stroke="#3b1d06"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path
        d="M18 14 C6 14 6 32 22 33 M46 14 C58 14 58 32 42 33"
        stroke="#ffc928"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M16 9 H48 V20 C48 32 41 39 32 39 C23 39 16 32 16 20 Z"
        fill="#ffc928"
        stroke="#3b1d06"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d="M22 13 V21 C22 27 25 31 28 33" stroke="#fff3b0" strokeWidth="3" strokeLinecap="round" />
      <rect x="28" y="38" width="8" height="8" fill="#e8a21b" stroke="#3b1d06" strokeWidth="2.6" />
      <path d="M19 55 L22 46 H42 L45 55 Z" fill="#a8622a" stroke="#3b1d06" strokeWidth="3" strokeLinejoin="round" />
      <path
        d="M32 15.5 L34 19.6 L38.5 20.2 L35.2 23.3 L36 27.8 L32 25.6 L28 27.8 L28.8 23.3 L25.5 20.2 L30 19.6 Z"
        fill="#fff6d0"
        stroke="#b06d08"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Two waving colonists for the "Сусіди" HUD button */
export function NeighboursIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" {...props}>
      {/* back colonist */}
      <path d="M36 56 C36 44 42 39 48 39 C54 39 60 44 60 56 Z" fill="#3f8fd8" stroke="#3b1d06" strokeWidth="3" />
      <circle cx="48" cy="30" r="9" fill="#ffd2a6" stroke="#3b1d06" strokeWidth="3" />
      <path d="M37 25 Q48 14 59 25 Q48 21 37 25 Z" fill="#3a2a1c" stroke="#3b1d06" strokeWidth="2.4" strokeLinejoin="round" />
      <circle cx="45" cy="31" r="1.5" fill="#3b1d06" />
      <circle cx="51" cy="31" r="1.5" fill="#3b1d06" />
      {/* front colonist */}
      <path d="M4 58 C4 44 11 38 20 38 C29 38 36 44 36 58 Z" fill="#55c41a" stroke="#3b1d06" strokeWidth="3" />
      <circle cx="20" cy="27" r="10.5" fill="#ffd2a6" stroke="#3b1d06" strokeWidth="3" />
      <path
        d="M6 22 Q20 6 34 22 L30 23 Q20 16 10 23 Z"
        fill="#f2452e"
        stroke="#3b1d06"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <circle cx="16.5" cy="28" r="1.7" fill="#3b1d06" />
      <circle cx="23.5" cy="28" r="1.7" fill="#3b1d06" />
      <path d="M15.5 32.5 Q20 36.5 24.5 32.5" stroke="#3b1d06" strokeWidth="2" strokeLinecap="round" />
      {/* waving hand */}
      <path d="M33 44 L41 33" stroke="#3b1d06" strokeWidth="7" strokeLinecap="round" />
      <path d="M33 44 L41 33" stroke="#55c41a" strokeWidth="3" strokeLinecap="round" />
      <circle cx="42" cy="31" r="4" fill="#ffd2a6" stroke="#3b1d06" strokeWidth="2.4" />
    </svg>
  );
}
