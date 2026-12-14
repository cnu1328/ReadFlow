/** ReadFlow mark: lines of text, one highlighted as it is spoken, and a sound wave. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id="rf-logo-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366f1" />
          <stop offset="1" stopColor="#a855f7" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#rf-logo-gradient)" />
      <rect x="6.5" y="9" width="12" height="2.6" rx="1.3" fill="#fff" opacity="0.92" />
      <rect x="6.5" y="14.7" width="8.5" height="2.6" rx="1.3" fill="#fde047" />
      <rect x="6.5" y="20.4" width="10.5" height="2.6" rx="1.3" fill="#fff" opacity="0.92" />
      <path d="M21 13.2c.9.8 1.4 1.8 1.4 2.8s-.5 2-1.4 2.8" stroke="#fff" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M23.8 10.6c1.6 1.5 2.5 3.4 2.5 5.4s-.9 3.9-2.5 5.4" stroke="#fff" strokeWidth="2" strokeLinecap="round" fill="none" opacity="0.75" />
    </svg>
  );
}
