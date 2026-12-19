import type { NodeCategory } from '../types/campus';

/**
 * Original, friendly Bitmoji-inspired universal college student avatar.
 * Used uniformly for ALL users — accessibility rules are enforced strictly
 * by the routing engine rather than represented through avatar appearance.
 */
export function CampusAvatar({
  facing = 'right',
  size = 44,
  className = '',
}: {
  facing?: 'left' | 'right';
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
      style={{
        transform: facing === 'left' ? 'scaleX(-1)' : undefined,
        transition: 'transform 0.25s ease',
      }}
    >
      <defs>
        <linearGradient id="st-skin" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F8D4BA" />
          <stop offset="100%" stopColor="#E4B08D" />
        </linearGradient>
        <linearGradient id="st-hoodie" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient id="st-hair" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3B2F2F" />
          <stop offset="100%" stopColor="#1B1616" />
        </linearGradient>
        <linearGradient id="st-bag" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#14B8A6" />
          <stop offset="100%" stopColor="#0F766E" />
        </linearGradient>
      </defs>

      {/* Soft ground shadow */}
      <ellipse cx="32" cy="57" rx="14" ry="3.5" fill="#1E293B" opacity="0.2" />

      {/* Casual campus backpack */}
      <rect x="17" y="25" width="10" height="16" rx="4.2" fill="url(#st-bag)" />
      <rect x="19" y="30.5" width="6" height="2" rx="1" fill="#99F6E4" opacity="0.85" />
      <path d="M25 25.5C26.5 23 28 22.5 29.5 24" stroke="#0F766E" strokeWidth="2.2" strokeLinecap="round" />

      {/* Legs & casual sneakers */}
      <rect x="26" y="40" width="5.8" height="13.5" rx="2.9" fill="#1E293B" />
      <rect x="33.2" y="40" width="5.8" height="13.5" rx="2.9" fill="#334155" />
      <ellipse cx="29.6" cy="54.4" rx="4.6" ry="2.3" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="0.9" />
      <path d="M26.5 54.4H33" stroke="#1A73E8" strokeWidth="1.2" strokeLinecap="round" />
      <ellipse cx="37.2" cy="54.4" rx="4.6" ry="2.3" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="0.9" />
      <path d="M34 54.4H40.5" stroke="#1A73E8" strokeWidth="1.2" strokeLinecap="round" />

      {/* Modern campus hoodie torso */}
      <path
        d="M23.5 26.8C23.5 24 25.8 22 28.6 22H35.4C38.2 22 40.5 24 40.5 26.8V41.2H23.5V26.8Z"
        fill="url(#st-hoodie)"
      />
      {/* Subtle 3D shading on hoodie */}
      <path
        d="M35 22.2H35.4C38.2 22.2 40.5 24 40.5 26.8V41.2H35V22.2Z"
        fill="#1E40AF"
        opacity="0.35"
      />
      {/* Hoodie drawstrings & pocket */}
      <line x1="32" y1="25.2" x2="32" y2="30.5" stroke="#BFDBFE" strokeWidth="1.3" strokeLinecap="round" />
      <line x1="35" y1="25.2" x2="35" y2="29.8" stroke="#BFDBFE" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M27.5 34.5H36.5V39H27.5V34.5Z" fill="#1E40AF" opacity="0.28" />

      {/* Friendly arm */}
      <path d="M36.5 27.2L41 35.5" stroke="#1D4ED8" strokeWidth="4.4" strokeLinecap="round" />
      <circle cx="41.4" cy="36.5" r="2.5" fill="url(#st-skin)" />

      {/* Stylized 3D head */}
      <circle cx="32.2" cy="13.8" r="9" fill="url(#st-skin)" />
      {/* Modern textured hair */}
      <path
        d="M23 13.4C23 7.6 27.4 4.2 32.8 4.2C38.2 4.2 41.6 7.6 41.3 11.7C39 9.9 36 9.3 32.8 9.3C28.8 9.3 25.6 10.7 23.6 13.4H23Z"
        fill="url(#st-hair)"
      />
      {/* Warm eyes, brow & friendly smile */}
      <circle cx="35.3" cy="14.2" r="1.3" fill="#1E293B" />
      <circle cx="35.75" cy="13.75" r="0.38" fill="#FFFFFF" />
      <path d="M33.2 11.4C34.4 10.8 35.8 10.9 36.8 11.6" stroke="#3B2F2F" strokeWidth="1" strokeLinecap="round" />
      <path d="M32.4 18.1C34.1 19.4 36.2 19.3 37.6 18" stroke="#9A5B3C" strokeWidth="1.35" strokeLinecap="round" />
      <circle cx="32.7" cy="16.5" r="1.25" fill="#F4A698" opacity="0.55" />
    </svg>
  );
}

/**
 * Hand-crafted miniature 3D/isometric SVG illustrations representing each campus facility.
 */
export function FacilityIllustration({
  category,
  isLiftClosed = false,
  className = 'h-full w-full',
}: {
  category: NodeCategory;
  isLiftClosed?: boolean;
  className?: string;
}) {
  switch (category) {
    case 'entrance':
      return (
        <svg viewBox="0 0 120 76" fill="none" className={className} aria-hidden="true">
          <rect width="120" height="76" fill="#DCEAD6" />
          <polygon points="10,60 60,36 110,60 60,76" fill="#EAE7E0" stroke="#D5D0C5" />
          <polygon points="12,62 28,54 36,58 20,66" fill="#2563EB" opacity="0.88" />
          <polygon points="28,44 60,28 92,44 60,60" fill="#F8FAFC" stroke="#CBD5E1" />
          <polygon points="28,44 28,22 60,6 60,28" fill="#E2E8F0" />
          <polygon points="60,28 60,6 92,22 92,44" fill="#CBD5E1" />
          <polygon points="44,36 76,36 60,44" fill="#BAE6FD" stroke="#0284C7" strokeWidth="1" />
          <polygon points="46,50 60,43 60,29 46,36" fill="#7DD3FC" opacity="0.8" />
          <polygon points="60,43 74,50 74,36 60,29" fill="#38BDF8" opacity="0.7" />
          <polygon points="44,54 60,46 76,54 60,62" fill="#FBC02D" opacity="0.85" />
          <circle cx="18" cy="40" r="8" fill="#5E9954" />
          <circle cx="102" cy="38" r="7" fill="#72B065" />
        </svg>
      );

    case 'lab':
      return (
        <svg viewBox="0 0 120 76" fill="none" className={className} aria-hidden="true">
          <rect width="120" height="76" fill="#E3F2F6" />
          <polygon points="14,52 60,28 106,52 60,72" fill="#F1F8FA" stroke="#38BDF8" strokeWidth="1.2" />
          <polygon points="14,52 14,18 60,4 60,28" fill="#BAE6FD" opacity="0.55" stroke="#0EA5E9" strokeWidth="0.9" />
          <polygon points="60,28 60,4 106,18 106,52" fill="#7DD3FC" opacity="0.45" stroke="#0EA5E9" strokeWidth="0.9" />
          <polygon points="68,16 96,24 96,35 68,27" fill="#FFFFFF" stroke="#0284C7" strokeWidth="0.9" />
          <polygon points="28,48 48,38 66,47 46,57" fill="#FFFFFF" stroke="#CBD5E1" />
          <rect x="37" y="34" width="9" height="7" rx="1" fill="#1E293B" stroke="#38BDF8" strokeWidth="1" />
          <rect x="49" y="38" width="9" height="7" rx="1" fill="#1E293B" stroke="#34D399" strokeWidth="1" />
          <polygon points="68,52 84,44 96,50 80,58" fill="#FEF08A" stroke="#CA8A04" strokeWidth="0.8" />
          <rect x="78" y="45" width="7" height="5" rx="1" fill="#374151" />
          <path d="M81 45L77 32L88 26" stroke="#F59E0B" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="88" cy="26" r="2.2" fill="#1E293B" />
        </svg>
      );

    case 'restroom':
      return (
        <svg viewBox="0 0 120 76" fill="none" className={className} aria-hidden="true">
          <rect width="120" height="76" fill="#E3F2FD" />
          <polygon points="18,54 60,30 102,54 60,72" fill="#FFFFFF" stroke="#60A5FA" strokeWidth="1.2" />
          <line x1="39" y1="42" x2="81" y2="63" stroke="#DBEAFE" />
          <line x1="81" y1="42" x2="39" y2="63" stroke="#DBEAFE" />
          <polygon points="18,54 18,16 60,4 60,30" fill="#DBEAFE" stroke="#93C5FD" />
          <polygon points="60,30 60,4 102,16 102,54" fill="#BFDBFE" stroke="#93C5FD" />
          <polygon points="56,30 56,16 62,19 62,48" fill="#60A5FA" opacity="0.85" />
          <rect x="28" y="29" width="12" height="12" rx="2" fill="#FFFFFF" stroke="#94A3B8" />
          <ellipse cx="38" cy="45" rx="8" ry="5" fill="#FFFFFF" stroke="#94A3B8" />
          <line x1="22" y1="31" x2="22" y2="47" stroke="#1A73E8" strokeWidth="2.4" strokeLinecap="round" />
          <polygon points="68,42 86,33 96,39 78,48" fill="#FFFFFF" stroke="#94A3B8" />
          <ellipse cx="82" cy="40" rx="5" ry="2.6" fill="#BFDBFE" stroke="#3B82F6" strokeWidth="0.7" />
          <rect x="74" y="16" width="16" height="11" rx="2" fill="#E0F2FE" stroke="#38BDF8" />
          <rect x="48" y="50" width="26" height="15" rx="7.5" fill="#1A73E8" />
          <text x="61" y="60.5" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#FFFFFF">
            WC
          </text>
        </svg>
      );

    case 'library':
      return (
        <svg viewBox="0 0 120 76" fill="none" className={className} aria-hidden="true">
          <rect width="120" height="76" fill="#F6EBDC" />
          <polygon points="14,54 60,30 106,54 60,72" fill="#EFE0C6" stroke="#CBB59B" strokeWidth="1.2" />
          <polygon points="14,54 14,18 60,4 60,30" fill="#E5D3B8" />
          <polygon points="60,30 60,4 106,18 106,54" fill="#D5BE9E" />
          <rect x="24" y="20" width="13" height="27" rx="1" fill="#7F5539" />
          <rect x="26" y="23" width="9" height="4" fill="#3B82F6" />
          <rect x="26" y="29" width="9" height="4" fill="#10B981" />
          <rect x="26" y="35" width="9" height="4" fill="#F59E0B" />
          <rect x="40" y="15" width="13" height="27" rx="1" fill="#6F4A31" />
          <rect x="42" y="18" width="9" height="4" fill="#EF4444" />
          <rect x="42" y="24" width="9" height="4" fill="#6366F1" />
          <rect x="42" y="30" width="9" height="4" fill="#14B8A6" />
          <polygon points="64,52 84,42 98,50 78,60" fill="#EADBC8" stroke="#A47148" />
          <path d="M80 42L84 36H76L80 42Z" fill="#137333" />
          <line x1="80" y1="42" x2="80" y2="48" stroke="#374151" strokeWidth="1.5" />
        </svg>
      );

    case 'cafeteria':
      return (
        <svg viewBox="0 0 120 76" fill="none" className={className} aria-hidden="true">
          <rect width="120" height="76" fill="#FBEFE2" />
          <polygon points="14,54 60,30 106,54 60,72" fill="#FFF7ED" stroke="#FDBA74" />
          <polygon points="14,54 14,18 60,4 60,30" fill="#FFEDD5" />
          <polygon points="60,30 60,4 106,18 106,54" fill="#FED7AA" />
          <polygon points="24,38 56,22 68,28 36,44" fill="#F8FAFC" stroke="#94A3B8" />
          <circle cx="42" cy="34" r="3.5" fill="#EF4444" />
          <circle cx="51" cy="29.5" r="3.5" fill="#F59E0B" />
          <circle cx="34" cy="38" r="3" fill="#10B981" />
          <polygon points="56,56 76,46 92,54 72,64" fill="#D4A373" stroke="#8C6239" />
          <circle cx="62" cy="58" r="3" fill="#475569" />
          <circle cx="88" cy="50" r="3" fill="#475569" />
          <ellipse cx="86" cy="34" rx="16" ry="8" fill="#137333" stroke="#0D5224" />
          <line x1="86" y1="34" x2="86" y2="50" stroke="#78350F" strokeWidth="1.8" />
        </svg>
      );

    case 'auditorium':
      return (
        <svg viewBox="0 0 120 76" fill="none" className={className} aria-hidden="true">
          <rect width="120" height="76" fill="#EFEBF4" />
          <polygon points="14,54 60,30 106,54 60,72" fill="#E7E1EC" stroke="#C084FC" />
          <polygon points="36,30 60,18 84,30 60,42" fill="#B08968" stroke="#6C462F" />
          <rect x="57" y="21" width="6" height="8" rx="1" fill="#3E2723" />
          <path d="M28 48Q60 36 92 48" stroke="#8B3A62" strokeWidth="6" strokeLinecap="round" />
          <path d="M24 57Q60 44 96 57" stroke="#6D284B" strokeWidth="6.5" strokeLinecap="round" />
          <path d="M32 64Q60 54 88 64" stroke="#541D39" strokeWidth="5.5" strokeLinecap="round" />
        </svg>
      );

    case 'classroom':
    case 'department':
      return (
        <svg viewBox="0 0 120 76" fill="none" className={className} aria-hidden="true">
          <rect width="120" height="76" fill="#EDF2F7" />
          <polygon points="14,54 60,30 106,54 60,72" fill="#F8FAFC" stroke="#94A3B8" />
          <polygon points="14,54 14,18 60,4 60,30" fill="#E2E8F0" />
          <polygon points="60,30 60,4 106,18 106,54" fill="#CBD5E1" />
          <rect x="66" y="13" width="28" height="15" rx="1.5" fill="#FFFFFF" stroke="#2563EB" strokeWidth="1.2" />
          <polygon points="28,48 48,38 58,43 38,53" fill="#CBD5E1" stroke="#64748B" />
          <polygon points="56,56 76,46 86,51 66,61" fill="#CBD5E1" stroke="#64748B" />
          <polygon points="44,40 64,30 74,35 54,45" fill="#E2E8F0" stroke="#64748B" />
        </svg>
      );

    case 'reception':
      return (
        <svg viewBox="0 0 120 76" fill="none" className={className} aria-hidden="true">
          <rect width="120" height="76" fill="#F3F7F5" />
          <polygon points="14,54 60,30 106,54 60,72" fill="#F8FAFC" stroke="#A7C4B5" />
          <polygon points="14,54 14,18 60,4 60,30" fill="#E8F0EC" />
          <polygon points="60,30 60,4 106,18 106,54" fill="#D5E3DC" />
          <path d="M36 46Q60 32 84 46V52Q60 38 36 52Z" fill="#B08968" stroke="#6C462F" />
          <rect x="54" y="31" width="12" height="8" rx="1" fill="#1E293B" stroke="#38BDF8" />
          <rect x="20" y="52" width="18" height="8" rx="3" fill="#3B82F6" />
          <rect x="82" y="52" width="18" height="8" rx="3" fill="#3B82F6" />
        </svg>
      );

    case 'lift':
      return (
        <svg viewBox="0 0 120 76" fill="none" className={className} aria-hidden="true">
          <rect width="120" height="76" fill={isLiftClosed ? '#FCE8E6' : '#E8F0FE'} />
          <rect x="34" y="10" width="52" height="58" rx="5" fill={isLiftClosed ? '#FEE2E2' : '#CBD5E1'} stroke={isLiftClosed ? '#C5221F' : '#64748B'} strokeWidth="2" />
          <rect x="40" y="24" width="19" height="42" rx="1.5" fill={isLiftClosed ? '#FCA5A5' : '#94A3B8'} stroke="#475569" strokeWidth="1" />
          <rect x="61" y="24" width="19" height="42" rx="1.5" fill={isLiftClosed ? '#FCA5A5' : '#94A3B8'} stroke="#475569" strokeWidth="1" />
          <rect x="48" y="14" width="24" height="7" rx="3.5" fill="#1E293B" />
          <circle cx="55" cy="17.5" r="2" fill={isLiftClosed ? '#EF4444' : '#34D399'} />
          <circle cx="65" cy="17.5" r="2" fill={isLiftClosed ? '#EF4444' : '#38BDF8'} />
          {isLiftClosed && (
            <>
              <rect x="28" y="37" width="64" height="15" rx="7.5" fill="#C5221F" />
              <text x="60" y="47.5" textAnchor="middle" fontSize="8" fontWeight="800" fill="#FFFFFF">
                CLOSED
              </text>
            </>
          )}
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 120 76" fill="none" className={className} aria-hidden="true">
          <rect width="120" height="76" fill="#E7F0E4" />
          <polygon points="14,54 60,30 106,54 60,72" fill="#F1F8EE" stroke="#97B58E" />
          <rect x="26" y="44" width="24" height="8" rx="2" fill="#A47148" />
          <rect x="70" y="44" width="24" height="8" rx="2" fill="#A47148" />
          <circle cx="60" cy="36" r="10" fill="#5E9954" />
          <circle cx="57" cy="33" r="5" fill="#81C784" opacity="0.7" />
        </svg>
      );
  }
}
