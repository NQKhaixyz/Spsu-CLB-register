"use client";

export function PenguinMascot({
  size = 54,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      className={`animal-host-svg animal-host-penguin ${className}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="penguinBody3d" cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#72c7ff" />
          <stop offset="55%" stopColor="#3592e8" />
          <stop offset="100%" stopColor="#1e5fa8" />
        </radialGradient>
        <radialGradient id="penguinBelly3d" cx="42%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="75%" stopColor="#fff7e8" />
          <stop offset="100%" stopColor="#ffe5c4" />
        </radialGradient>
        <linearGradient id="penguinScarf3d" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ff9bb5" />
          <stop offset="100%" stopColor="#ff5f8a" />
        </linearGradient>
      </defs>

      <ellipse cx="40" cy="73" rx="22" ry="5" fill="rgba(118, 92, 74, 0.2)" />

      {/* Plump 3D wings */}
      <ellipse cx="16" cy="48" rx="8" ry="13" transform="rotate(20 16 48)" fill="url(#penguinBody3d)" />
      <ellipse cx="64" cy="48" rx="8" ry="13" transform="rotate(-20 64 48)" fill="url(#penguinBody3d)" />

      {/* Tiny orange feet */}
      <ellipse cx="29" cy="69" rx="8" ry="4.5" fill="#ffb13b" stroke="#e08212" strokeWidth="1.4" />
      <ellipse cx="51" cy="69" rx="8" ry="4.5" fill="#ffb13b" stroke="#e08212" strokeWidth="1.4" />

      {/* Chubby 3D torso + head */}
      <rect x="17" y="13" width="46" height="55" rx="23" fill="url(#penguinBody3d)" />
      {/* Glossy highlight on forehead */}
      <ellipse cx="32" cy="21" rx="10" ry="4.5" transform="rotate(-18 32 21)" fill="rgba(255,255,255,0.34)" />

      {/* Cream heart face + tummy */}
      <path
        d="M23 31 C23 21, 37 21, 40 27 C43 21, 57 21, 57 31 L58 51 C58 61, 50 65, 40 65 C30 65, 22 61, 22 51 Z"
        fill="url(#penguinBelly3d)"
      />

      {/* Kawaii starry eyes */}
      <ellipse cx="30" cy="34" rx="3.8" ry="4.4" fill="#23192d" />
      <circle cx="28.7" cy="32.3" r="1.5" fill="#ffffff" />
      <circle cx="31.3" cy="35.3" r="0.7" fill="#ffffff" />
      <ellipse cx="50" cy="34" rx="3.8" ry="4.4" fill="#23192d" />
      <circle cx="48.7" cy="32.3" r="1.5" fill="#ffffff" />
      <circle cx="51.3" cy="35.3" r="0.7" fill="#ffffff" />

      {/* Rosy cheeks */}
      <ellipse cx="24" cy="39" rx="4.2" ry="2.5" fill="#ff84a6" opacity="0.65" />
      <ellipse cx="56" cy="39" rx="4.2" ry="2.5" fill="#ff84a6" opacity="0.65" />

      {/* Cute 3D beak */}
      <path d="M35 37 Q40 34 45 37 Q40 45 35 37 Z" fill="#ffb830" stroke="#dc8308" strokeWidth="1.2" />

      {/* Pastel pink cozy scarf */}
      <rect x="20" y="45" width="40" height="8" rx="4" fill="url(#penguinScarf3d)" />
      <rect x="46" y="49" width="8" height="12" rx="3.5" transform="rotate(-8 46 49)" fill="url(#penguinScarf3d)" />
      <circle cx="31" cy="49" r="1.6" fill="#fff0f5" />
      <circle cx="38" cy="49" r="1.6" fill="#fff0f5" />
    </svg>
  );
}

export function SquirrelMascot({
  size = 54,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      className={`animal-host-svg animal-host-squirrel ${className}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="squirrelTail3d" cx="35%" cy="25%" r="72%">
          <stop offset="0%" stopColor="#d98a52" />
          <stop offset="60%" stopColor="#ad5c2c" />
          <stop offset="100%" stopColor="#7c3a14" />
        </radialGradient>
        <radialGradient id="squirrelBody3d" cx="38%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#e89c64" />
          <stop offset="60%" stopColor="#bf6c38" />
          <stop offset="100%" stopColor="#8d461d" />
        </radialGradient>
        <radialGradient id="squirrelBelly3d" cx="45%" cy="35%" r="68%">
          <stop offset="0%" stopColor="#fffaf0" />
          <stop offset="100%" stopColor="#ffe5c2" />
        </radialGradient>
      </defs>

      <ellipse cx="40" cy="73" rx="23" ry="5" fill="rgba(118, 92, 74, 0.2)" />

      {/* Big fluffy 3D curled tail */}
      <path
        d="M52 62 C70 62, 76 42, 68 25 C62 14, 48 18, 50 30 C51 36, 58 37, 56 44 C54 50, 48 52, 48 58 Z"
        fill="url(#squirrelTail3d)"
      />
      <path
        d="M62 24 C66 28, 67 36, 63 42"
        fill="none"
        stroke="rgba(255, 224, 190, 0.48)"
        strokeWidth="3"
        strokeLinecap="round"
      />

      {/* Fluffy pointed ears */}
      <path d="M23 23 L19 9 L33 17 Z" fill="url(#squirrelBody3d)" />
      <path d="M23.5 20 L21.5 13 L29 17.5 Z" fill="#ffb8cb" />
      <path d="M47 23 L51 9 L37 17 Z" fill="url(#squirrelBody3d)" />
      <path d="M46.5 20 L48.5 13 L41 17.5 Z" fill="#ffb8cb" />

      {/* Cute pink ribbon bow between ears */}
      <g transform="translate(35, 16)">
        <ellipse cx="-5" cy="0" rx="5.2" ry="3.5" transform="rotate(-16 -5 0)" fill="#ff6b98" stroke="#fff" strokeWidth="1" />
        <ellipse cx="5" cy="0" rx="5.2" ry="3.5" transform="rotate(16 5 0)" fill="#ff6b98" stroke="#fff" strokeWidth="1" />
        <circle cx="0" cy="0.5" r="2.6" fill="#ffe169" />
      </g>

      {/* Body */}
      <ellipse cx="35" cy="54" rx="17" ry="16" fill="url(#squirrelBody3d)" />
      <ellipse cx="35" cy="55" rx="11" ry="11.5" fill="url(#squirrelBelly3d)" />

      {/* Tiny feet */}
      <ellipse cx="26" cy="69" rx="6.5" ry="4" fill="#a85626" />
      <ellipse cx="44" cy="69" rx="6.5" ry="4" fill="#a85626" />

      {/* Chibi Head */}
      <ellipse cx="35" cy="32" rx="19" ry="15.5" fill="url(#squirrelBody3d)" />
      <ellipse cx="28" cy="23" rx="7" ry="3" transform="rotate(-14 28 23)" fill="rgba(255,255,255,0.28)" />
      {/* Cream cheeks */}
      <ellipse cx="26" cy="36.5" rx="7.5" ry="6" fill="url(#squirrelBelly3d)" opacity="0.92" />
      <ellipse cx="44" cy="36.5" rx="7.5" ry="6" fill="url(#squirrelBelly3d)" opacity="0.92" />

      {/* Starry eyes */}
      <ellipse cx="27.5" cy="31" rx="3.4" ry="4" fill="#23192d" />
      <circle cx="26.3" cy="29.5" r="1.4" fill="#ffffff" />
      <ellipse cx="42.5" cy="31" rx="3.4" ry="4" fill="#23192d" />
      <circle cx="41.3" cy="29.5" r="1.4" fill="#ffffff" />

      {/* Cute pink nose, cheeks & smile */}
      <ellipse cx="35" cy="34.5" rx="2.5" ry="1.8" fill="#ff6b8b" />
      <path d="M32 37.5 Q35 40 38 37.5" fill="none" stroke="#683118" strokeWidth="1.6" strokeLinecap="round" />
      <ellipse cx="21.5" cy="36" rx="3.5" ry="2.1" fill="#ff84a6" opacity="0.65" />
      <ellipse cx="48.5" cy="36" rx="3.5" ry="2.1" fill="#ff84a6" opacity="0.65" />

      {/* Shiny golden acorn held in paws */}
      <g transform="translate(30, 50)">
        <ellipse cx="5" cy="7" rx="5.5" ry="6.2" fill="#f7c852" stroke="#c88116" strokeWidth="1.2" />
        <path d="M-1 4 Q5 -1 11 4 Z" fill="#9c5624" stroke="#6c340e" strokeWidth="1" />
        <path d="M5 -1 V1.5" stroke="#6c340e" strokeWidth="1.6" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function PenguinAndSquirrelDuo({ className = "" }: { className?: string }) {
  return (
    <div className={`animal-duo-crest ${className}`} aria-hidden="true">
      <PenguinMascot size={58} />
      <SquirrelMascot size={58} />
    </div>
  );
}
