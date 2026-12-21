/**
 * Arjun, who built CreatorPayin and walks visitors through it. Original artwork, pure SVG + CSS:
 * no animation library, so it stays light on budget phones. Poses swap the arms; the face blinks and the body breathes.
 */
export type Pose = 'wave' | 'point' | 'phone' | 'cheer';

export function Arjun({ pose = 'wave', size = 260, className = '' }: { pose?: Pose; size?: number; className?: string }) {
  return (
    <svg className={`arjun pose-${pose} ${className}`} width={size} height={size * 1.25} viewBox="0 0 240 300" role="img" aria-label="Arjun, the founder of CreatorPayin">
      <defs>
        <linearGradient id="aj-hood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1E6B4D" /><stop offset="1" stopColor="#0E3B2E" /></linearGradient>
        <linearGradient id="aj-skin" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#D9A07A" /><stop offset="1" stopColor="#B97A55" /></linearGradient>
        <radialGradient id="aj-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#5EBE97" stopOpacity=".55" /><stop offset="1" stopColor="#5EBE97" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse className="aj-shadow" cx="120" cy="292" rx="62" ry="7" fill="#071D16" opacity=".18" />
      <g className="aj-body">
        {/* back arm */}
        <g className="aj-arm-l">
          <path d="M78 178 C62 196 58 222 64 246" stroke="url(#aj-hood)" strokeWidth="24" strokeLinecap="round" fill="none" />
          <circle cx="65" cy="250" r="11" fill="url(#aj-skin)" />
        </g>
        {/* torso: hoodie with pocket and the CreatorPayin mark */}
        <path d="M70 176 C70 150 92 138 120 138 C148 138 170 150 170 176 L174 270 C174 280 166 286 156 286 L84 286 C74 286 66 280 66 270 Z" fill="url(#aj-hood)" />
        <path d="M96 238 L144 238 L150 268 L90 268 Z" fill="#0B3226" opacity=".55" />
        <path d="M104 146 C110 160 130 160 136 146" stroke="#0B3226" strokeWidth="4" fill="none" strokeLinecap="round" />
        <g transform="translate(110 186)"><rect x="0" y="10" width="5" height="12" rx="1.5" fill="#E6A12B" /><rect x="7" y="5" width="5" height="17" rx="1.5" fill="#E6A12B" /><rect x="14" y="0" width="5" height="22" rx="1.5" fill="#5EBE97" /></g>
        <path d="M112 152 L112 178 M128 152 L128 176" stroke="#D6F7E8" strokeWidth="2.4" strokeLinecap="round" opacity=".8" />
        {/* neck and head */}
        <rect x="108" y="122" width="24" height="22" rx="8" fill="#B97A55" />
        <g className="aj-head">
          <ellipse cx="120" cy="92" rx="38" ry="42" fill="url(#aj-skin)" />
          <ellipse cx="82" cy="96" rx="6" ry="9" fill="#C68A64" /><ellipse cx="158" cy="96" rx="6" ry="9" fill="#C68A64" />
          {/* hair */}
          <path d="M80 86 C76 56 98 40 124 42 C150 44 166 60 160 88 C156 74 148 66 136 64 C126 72 106 74 92 70 C86 74 82 80 80 86 Z" fill="#1C1511" />
          <path d="M124 42 C138 34 156 40 160 54 C150 48 140 48 130 52 Z" fill="#2A201A" />
          {/* brows, eyes, smile */}
          <path d="M98 84 Q105 80 112 83 M128 83 Q135 80 142 84" stroke="#1C1511" strokeWidth="3.4" strokeLinecap="round" fill="none" />
          <g className="aj-eyes"><ellipse cx="105" cy="96" rx="4.2" ry="5" fill="#1C1511" /><ellipse cx="135" cy="96" rx="4.2" ry="5" fill="#1C1511" /><circle cx="106.5" cy="94.5" r="1.3" fill="#fff" /><circle cx="136.5" cy="94.5" r="1.3" fill="#fff" /></g>
          <path d="M118 100 Q120 108 116 110" stroke="#A86B48" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path className="aj-mouth" d="M106 116 Q120 128 134 116" stroke="#7A3B2A" strokeWidth="3.4" fill="#fff" strokeLinejoin="round" />
          <ellipse cx="96" cy="108" rx="6" ry="3.5" fill="#E07A6A" opacity=".28" /><ellipse cx="144" cy="108" rx="6" ry="3.5" fill="#E07A6A" opacity=".28" />
        </g>
        {/* front arm: changes with the pose */}
        <g className="aj-arm-r">
          <path className="aj-up" d="M162 176 C178 160 188 136 186 112" stroke="url(#aj-hood)" strokeWidth="24" strokeLinecap="round" fill="none" />
          <g className="aj-hand"><circle cx="186" cy="104" r="12" fill="url(#aj-skin)" /><path d="M180 92 L182 84 M186 91 L187 82 M192 93 L195 85" stroke="#B97A55" strokeWidth="5" strokeLinecap="round" /></g>
        </g>
        <g className="aj-phone-arm">
          <path d="M162 178 C176 196 178 214 168 228" stroke="url(#aj-hood)" strokeWidth="24" strokeLinecap="round" fill="none" />
          <g transform="translate(150 196) rotate(-12)">
            <rect x="0" y="0" width="34" height="58" rx="7" fill="#0C1A15" /><rect x="3" y="5" width="28" height="46" rx="4" fill="#E6F6EE" />
            <rect x="7" y="12" width="20" height="4" rx="2" fill="#5EBE97" /><rect x="7" y="20" width="14" height="4" rx="2" fill="#E6A12B" /><rect x="7" y="38" width="20" height="8" rx="3" fill="#174D38" />
          </g>
          <circle cx="166" cy="232" r="11" fill="url(#aj-skin)" />
        </g>
        <g className="aj-point-arm">
          <path d="M162 180 C186 182 204 176 218 164" stroke="url(#aj-hood)" strokeWidth="24" strokeLinecap="round" fill="none" />
          <circle cx="222" cy="160" r="11" fill="url(#aj-skin)" /><path d="M226 154 L238 146" stroke="#C68A64" strokeWidth="7" strokeLinecap="round" />
        </g>
      </g>
      <g className="aj-sparkles" aria-hidden="true">
        <circle cx="40" cy="70" r="26" fill="url(#aj-glow)" /><path d="M40 58 L43 67 L52 70 L43 73 L40 82 L37 73 L28 70 L37 67 Z" fill="#E6A12B" />
        <path d="M206 40 L208 46 L214 48 L208 50 L206 56 L204 50 L198 48 L204 46 Z" fill="#5EBE97" />
      </g>
    </svg>
  );
}
