import React from 'react';

interface LogoMarkProps {
  size?: number;
  className?: string;
}

export const LogoMark: React.FC<LogoMarkProps> = ({ size = 40, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ishanLogoBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F6C2D5" />
          <stop offset="55%" stopColor="#EFA9C3" />
          <stop offset="100%" stopColor="#C97491" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill="url(#ishanLogoBg)" />
      <rect x="14" y="14" width="36" height="36" rx="9" stroke="#FFFDFB" strokeWidth="2.8" />
      <path
        d="M32 41.2c-.9-.8-10.2-7.1-10.2-14.1 0-3.9 3-6.8 6.6-6.8 2.1 0 3.6 1.3 3.6 1.3s1.5-1.3 3.6-1.3c3.6 0 6.6 2.9 6.6 6.8 0 7-9.3 13.3-10.2 14.1Z"
        fill="#FFFDFB"
        fillOpacity="0.28"
        stroke="#FFFDFB"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
    </svg>
  );
};
