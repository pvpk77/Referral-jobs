/** The CreatorPayin mark: a reward block filling up. Three segments earned, one still to go. */
export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" className="lm-bg" fill="#0F6B52" />
      <rect x="6" y="13" width="4" height="6" rx="1" fill="#F2A71B" />
      <rect x="11.5" y="10" width="4" height="12" rx="1" fill="#F2A71B" />
      <rect x="17" y="7" width="4" height="18" rx="1" fill="#F2A71B" />
      <rect x="22.5" y="7" width="4" height="18" rx="1" fill="none" className="lm-ring" stroke="#7FD1B3" strokeWidth="1.5" />
    </svg>
  );
}

export const Logo = ({ size }: { size?: number }) => (
  <span className="logo" style={{ padding: 0 }}><LogoMark size={size} />CreatorPayin</span>
);
