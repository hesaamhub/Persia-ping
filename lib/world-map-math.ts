export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface DetectedIpLocation extends GeoPoint {
  ip: string;
  countryCode: string;
  countryFa: string;
  countryEn: string;
  cityFa: string;
  cityEn: string;
}

export const DEFAULT_ORIGIN_IP_LOCATION: DetectedIpLocation = {
  ip: '5.120.142.88',
  countryCode: 'IR',
  countryFa: 'ایران',
  countryEn: 'Iran',
  cityFa: 'تهران',
  cityEn: 'Tehran',
  lat: 35.6892,
  lon: 51.389,
};

/**
 * ISO 3166-1 numeric codes used in world-atlas/countries-110m.json
 * so the active IP country polygon can be highlighted cleanly on the map.
 */
export const COUNTRY_NUMERIC_IDS: Record<string, string> = {
  IR: '364',
  DE: '276',
  SE: '752',
  NL: '528',
  FI: '246',
  GB: '826',
  FR: '250',
  CH: '756',
  AT: '040',
  TR: '792',
  US: '840',
  CA: '124',
  SG: '702',
  AE: '784',
  JP: '392',
  PL: '616',
  IT: '380',
  ES: '724',
  AU: '036',
  BR: '076',
};

export const COUNTRY_CENTROIDS: Record<
  string,
  { lat: number; lon: number; nameFa: string; nameEn: string }
> = {
  IR: { lat: 32.4279, lon: 53.688, nameFa: 'ایران', nameEn: 'Iran' },
  DE: { lat: 51.1657, lon: 10.4515, nameFa: 'آلمان', nameEn: 'Germany' },
  SE: { lat: 60.1282, lon: 18.6435, nameFa: 'سوئد', nameEn: 'Sweden' },
  NL: { lat: 52.1326, lon: 5.2913, nameFa: 'هلند', nameEn: 'Netherlands' },
  FI: { lat: 61.9241, lon: 25.7482, nameFa: 'فنلاند', nameEn: 'Finland' },
  GB: { lat: 55.3781, lon: -3.436, nameFa: 'انگلستان', nameEn: 'United Kingdom' },
  FR: { lat: 46.2276, lon: 2.2137, nameFa: 'فرانسه', nameEn: 'France' },
  CH: { lat: 46.8182, lon: 8.2275, nameFa: 'سوئیس', nameEn: 'Switzerland' },
  AT: { lat: 47.5162, lon: 14.5501, nameFa: 'اتریش', nameEn: 'Austria' },
  TR: { lat: 38.9637, lon: 35.2433, nameFa: 'ترکیه', nameEn: 'Turkey' },
  US: { lat: 39.8283, lon: -98.5795, nameFa: 'آمریکا', nameEn: 'United States' },
  CA: { lat: 56.1304, lon: -106.3468, nameFa: 'کانادا', nameEn: 'Canada' },
  SG: { lat: 1.3521, lon: 103.8198, nameFa: 'سنگاپور', nameEn: 'Singapore' },
};

export function getCountryNumericId(countryCode: string): string | null {
  return COUNTRY_NUMERIC_IDS[countryCode.trim().toUpperCase()] ?? null;
}

/**
 * Returns an editorial zoom multiplier tailored to each country's physical footprint
 * so both compact nations (NL/CH/SG) and large countries (US/CA/IR) frame cleanly.
 */
export function getZoomForCountry(countryCode: string): number {
  const code = countryCode.trim().toUpperCase();
  const zooms: Record<string, number> = {
    IR: 4.5,
    DE: 5.5,
    SE: 4.1,
    NL: 6.2,
    FI: 4.3,
    GB: 5.2,
    FR: 5.1,
    CH: 6.3,
    AT: 5.9,
    TR: 4.8,
    US: 3.1,
    CA: 2.9,
    SG: 6.8,
  };
  return zooms[code] ?? 4.6;
}

export interface CameraTransformInput {
  targetX: number;
  targetY: number;
  viewportWidth: number;
  viewportHeight: number;
  zoom: number;
  anchorXRatio?: number;
  anchorYRatio?: number;
}

export interface CameraTransform {
  tx: number;
  ty: number;
  scale: number;
}

/**
 * Computes the SVG group translation (tx, ty) and scale such that the projected
 * point (targetX, targetY) renders at (viewportWidth * anchorXRatio, viewportHeight * anchorYRatio).
 */
export function computeMapCameraTransform({
  targetX,
  targetY,
  viewportWidth,
  viewportHeight,
  zoom,
  anchorXRatio = 0.5,
  anchorYRatio = 0.62,
}: CameraTransformInput): CameraTransform {
  const safeZoom = Math.min(8, Math.max(1.2, zoom));
  const anchorX = viewportWidth * anchorXRatio;
  const anchorY = viewportHeight * anchorYRatio;
  return {
    scale: safeZoom,
    tx: anchorX - targetX * safeZoom,
    ty: anchorY - targetY * safeZoom,
  };
}

export const DEFAULT_TELEGRAM_SUPPORT_URL = 'https://t.me/Echclub_Admin';

export interface TelegramNormalizationResult {
  valid: boolean;
  url: string | null;
  handle: string | null;
  error?: string;
}

/**
 * Validates and normalizes admin-configured Telegram support links.
 * Accepts:
 *   - https://t.me/username (or telegram.me)
 *   - t.me/username
 *   - @username
 *   - https://t.me/+InviteHash
 * Rejects non-Telegram hosts and unsafe schemes (javascript:, data:, etc.).
 */
export function normalizeTelegramSupportUrl(raw: string): TelegramNormalizationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, url: null, handle: null, error: 'Telegram support link is required.' };
  }

  // Handle @username shorthand
  if (trimmed.startsWith('@')) {
    const username = trimmed.slice(1).trim();
    if (!/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(username)) {
      return {
        valid: false,
        url: null,
        handle: null,
        error: 'Enter a valid Telegram username (4-32 letters, digits, or underscores).',
      };
    }
    return {
      valid: true,
      url: `https://t.me/${username}`,
      handle: `@${username}`,
    };
  }

  // Allow bare t.me/... or telegram.me/... without scheme
  const withScheme = /^(t\.me|telegram\.me)\//i.test(trimmed)
    ? `https://${trimmed}`
    : trimmed;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return {
      valid: false,
      url: null,
      handle: null,
      error: 'Enter a valid Telegram URL such as https://t.me/your_support',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      url: null,
      handle: null,
      error: 'Only https://t.me links are supported.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== 't.me' && host !== 'www.t.me' && host !== 'telegram.me') {
    return {
      valid: false,
      url: null,
      handle: null,
      error: 'Support link must point to t.me or telegram.me.',
    };
  }

  const slug = parsed.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
  const isValidHandle = /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(slug);
  const isValidInvite = /^\+[A-Za-z0-9_-]{8,48}$/.test(slug);

  if (!isValidHandle && !isValidInvite) {
    return {
      valid: false,
      url: null,
      handle: null,
      error: 'Include a valid Telegram username or invite path after t.me/.',
    };
  }

  return {
    valid: true,
    url: `https://t.me/${slug}`,
    handle: isValidHandle ? `@${slug}` : slug,
  };
}
