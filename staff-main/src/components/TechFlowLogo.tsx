import React, { useId } from 'react';

export interface TechFlowLogoProps {
  variant?: 'center' | 'staff';
  size?: number;
  className?: string;
  title?: string;
}

export const TechFlowLogo: React.FC<TechFlowLogoProps> = ({
  variant = 'staff',
  size = 40,
  className = '',
  title,
}) => {
  const uid = useId().replace(/:/g, '');
  const isStaff = variant === 'staff';
  const label = title ?? (isStaff ? 'TechFlow Staff OS' : 'TechFlow Center');

  const bgId = `tf-bg-${uid}`;
  const topGlowId = `tf-glow-${uid}`;
  const tfGradId = `tf-grad-${uid}`;
  const tfTopGradId = `tf-top-${uid}`;
  const rimGradId = `tf-rim-${uid}`;
  const emeraldGlowId = `tf-eglow-${uid}`;
  const emeraldGradId = `tf-egrad-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 512 512"
      role="img"
      aria-label={label}
      className={className}
    >
      <defs>
        {isStaff ? (
          <linearGradient id={bgId} x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#09152B" />
            <stop offset="58%" stopColor="#0C1D3B" />
            <stop offset="100%" stopColor="#0F244A" />
          </linearGradient>
        ) : (
          <linearGradient id={bgId} x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#09152B" />
            <stop offset="52%" stopColor="#0F244A" />
            <stop offset="100%" stopColor="#173A7A" />
          </linearGradient>
        )}

        <radialGradient id={topGlowId} cx="22%" cy="16%" r="58%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity={isStaff ? 0.16 : 0.24} />
          <stop offset="100%" stopColor="#2563EB" stopOpacity={0} />
        </radialGradient>

        <linearGradient id={tfGradId} x1="110" y1="128" x2="404" y2="372" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="48%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>

        <linearGradient id={tfTopGradId} x1="108" y1="128" x2="412" y2="190" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7DD3FC" />
          <stop offset="55%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>

        <linearGradient id={rimGradId} x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity={0.32} />
          <stop offset="50%" stopColor="#FFFFFF" stopOpacity={0.06} />
          <stop offset="100%" stopColor={isStaff ? '#34D399' : '#2563EB'} stopOpacity={0.34} />
        </linearGradient>

        {isStaff && (
          <>
            <radialGradient id={emeraldGlowId} cx="78%" cy="78%" r="48%">
              <stop offset="0%" stopColor="#10B981" stopOpacity={0.28} />
              <stop offset="100%" stopColor="#10B981" stopOpacity={0} />
            </radialGradient>
            <linearGradient id={emeraldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#34D399" />
              <stop offset="100%" stopColor="#10B981" />
            </linearGradient>
          </>
        )}
      </defs>

      <rect width="512" height="512" rx="112" fill={`url(#${bgId})`} />
      <rect width="512" height="512" rx="112" fill={`url(#${topGlowId})`} />
      {isStaff && <rect width="512" height="512" rx="112" fill={`url(#${emeraldGlowId})`} />}
      <rect
        x="10"
        y="10"
        width="492"
        height="492"
        rx="102"
        fill="none"
        stroke={`url(#${rimGradId})`}
        strokeWidth="4"
      />

      <g transform="translate(256 256) scale(0.96) translate(-256 -256)">
        {/* Geometric Slanted T */}
        <path d="M108 134 L276 134 L263 182 L95 182 Z" fill={`url(#${tfTopGradId})`} />
        <path d="M167 182 L219 182 L182 356 L130 356 Z" fill={`url(#${tfGradId})`} />

        {/* Geometric Slanted F */}
        <path d="M276 134 L328 134 L291 356 L239 356 Z" fill={`url(#${tfGradId})`} />
        <path d="M324 134 L424 134 L411 182 L311 182 Z" fill={`url(#${tfTopGradId})`} />
        <path
          d="M306 226 L396 226 L383 272 L293 272 Z"
          fill={isStaff ? `url(#${emeraldGradId})` : `url(#${tfTopGradId})`}
        />

        {isStaff ? (
          <>
            <path d="M138 386 L284 386 L274 402 L128 402 Z" fill={`url(#${emeraldGradId})`} opacity={0.92} />
            <circle cx="368" cy="364" r="54" fill="#09152B" />
            <circle cx="368" cy="364" r="41" fill={`url(#${emeraldGradId})`} />
            <circle
              cx="368"
              cy="364"
              r="41"
              fill="none"
              stroke="#A7F3D0"
              strokeOpacity={0.55}
              strokeWidth="3"
            />
            <path
              d="M350 364.5 L362.5 377 L387 351"
              fill="none"
              stroke="#06221A"
              strokeWidth="9.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : (
          <>
            <path d="M138 386 L244 386 L234 400 L128 400 Z" fill={`url(#${tfGradId})`} opacity={0.72} />
            <path d="M258 386 L306 386 L296 400 L248 400 Z" fill="#38BDF8" opacity={0.45} />
          </>
        )}
      </g>
    </svg>
  );
};
