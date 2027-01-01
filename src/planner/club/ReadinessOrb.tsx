/*
 * One činnost of a club as a circle: the ring and the liquid say how many of its places are taken, the number in the
 * middle says it in percent. `ReadyBar` beside it is the second question: how many of those players have everything the
 * visit needs (the hatched rest still owes something).
 */
import { useId, type CSSProperties } from 'react';

const LENGTH = 2 * Math.PI * 36;
const WAVE = 'M0 0q10-5 20 0t20 0 20 0 20 0 20 0 20 0V90H0Z';

export function ReadinessOrb({ percent, color, size }: { percent: number; color: string; size: number }) {
  const id = useId();
  const part = Math.min(1, Math.max(0, percent / 100));
  const small = size < 60;
  const digits = (percent >= 100 ? 17 : 20) + (small ? 2 : 0);
  return (
    <svg className="rd-orb" width={size} height={size} viewBox="0 0 80 80" role="img" aria-label={`Obsazeno ${percent} %`}>
      <defs>
        <clipPath id={`${id}c`}><circle cx="40" cy="40" r="30" /></clipPath>
        <radialGradient id={`${id}g`} cx=".35" cy=".22" r=".95">
          <stop offset="0" stopColor="#fff" stopOpacity=".25" />
          <stop offset=".45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".35" />
        </radialGradient>
      </defs>
      <circle className="rd-orb-track" cx="40" cy="40" r="36" />
      {part > 0 ? <circle className="rd-orb-ring" cx="40" cy="40" r="36" stroke={color} strokeDasharray={LENGTH} strokeDashoffset={LENGTH * (1 - part)} transform="rotate(-90 40 40)" /> : null}
      <circle className="rd-orb-glass" cx="40" cy="40" r="30" />
      {part > 0 ? (
        <g clipPath={`url(#${id}c)`}>
          <g className="rd-orb-level" style={{ transform: `translateY(${part >= 1 ? 4 : 70 - 60 * part}px)` }}>
            <path className="rd-wave is-back" d={WAVE} fill={color} opacity=".45" />
            <path className="rd-wave" d={WAVE} style={{ fill: `color-mix(in srgb, ${color} 76%, #00121d)` }} />
          </g>
        </g>
      ) : null}
      <circle cx="40" cy="40" r="30" fill={`url(#${id}g)`} />
      <text x="40" y="47" style={{ fontSize: digits }}>{percent}<tspan dx="1.5" style={{ fontSize: small ? 15 : 13 }}>%</tspan></text>
    </svg>
  );
}

export function ReadyBar({ ready, of }: { ready: number; of: number }) {
  return (
    <span className={`rd-ready${of === 0 ? ' is-none' : ''}`} style={{ '--ready': `${of > 0 ? (ready / of) * 100 : 0}%` } as CSSProperties} aria-hidden="true"><i /></span>
  );
}
