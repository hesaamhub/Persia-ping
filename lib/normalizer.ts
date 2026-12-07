export const IRAN_FLAG = '\u{1F1EE}\u{1F1F7}';
export const IRAN_SUBTITLE_FA = 'ویژه ایرانیان خارج از کشور';
export const IRAN_SUBTITLE_EN = 'For Iranians abroad';

const FLAG_RE = /[\u{1F1E6}-\u{1F1FF}]{2}/gu;
const BRAND_STRIP_RE = /\b(ech\s*vpn|echvpn|echclub|marzban|pasarguard|hiddify)\b/gi;
const FUN_WORDS_RE =
  /\b(crown|hummus|falafel|kebab|baklava|saffron|lotus|phoenix|dragon|titan|vip|pro|ultra|turbo|max|plus|special|premium|fast|lite|gaming|game|stream|streaming|netflix|youtube|disney|direct|tunnel|relay|bridge|vless|vmess|trojan|ss|shadowsocks|wg|wireguard|reality|grpc|ws|tcp|xtls|vision)\b/gi;

const COUNTRY_INFO: Record<
  string,
  { name_en: string; name_fa: string; default_city_en: string; default_city_fa: string }
> = {
  NL: { name_en: 'Netherlands', name_fa: 'هلند', default_city_en: 'Amsterdam', default_city_fa: 'آمستردام' },
  DE: { name_en: 'Germany', name_fa: 'آلمان', default_city_en: 'Frankfurt', default_city_fa: 'فرانکفورت' },
  GB: { name_en: 'United Kingdom', name_fa: 'انگلستان', default_city_en: 'London', default_city_fa: 'لندن' },
  US: { name_en: 'United States', name_fa: 'آمریکا', default_city_en: 'New York', default_city_fa: 'نیویورک' },
  FR: { name_en: 'France', name_fa: 'فرانسه', default_city_en: 'Paris', default_city_fa: 'پاریس' },
  SE: { name_en: 'Sweden', name_fa: 'سوئد', default_city_en: 'Stockholm', default_city_fa: 'استکهلم' },
  FI: { name_en: 'Finland', name_fa: 'فنلاند', default_city_en: 'Helsinki', default_city_fa: 'هلسینکی' },
  TR: { name_en: 'Turkey', name_fa: 'ترکیه', default_city_en: 'Istanbul', default_city_fa: 'استانبول' },
  AE: { name_en: 'UAE', name_fa: 'امارات', default_city_en: 'Dubai', default_city_fa: 'دبی' },
  SG: { name_en: 'Singapore', name_fa: 'سنگاپور', default_city_en: 'Singapore', default_city_fa: 'سنگاپور' },
  JP: { name_en: 'Japan', name_fa: 'ژاپن', default_city_en: 'Tokyo', default_city_fa: 'توکیو' },
  BR: { name_en: 'Brazil', name_fa: 'برزیل', default_city_en: 'Sao Paulo', default_city_fa: 'سائوپائولو' },
  IR: { name_en: 'Iran', name_fa: 'ایران', default_city_en: 'Tehran', default_city_fa: 'تهران' },
};

const CITY_KEYWORDS: Record<string, [string, string, string]> = {
  amsterdam: ['NL', 'Amsterdam', 'آمستردام'],
  frankfurt: ['DE', 'Frankfurt', 'فرانکفورت'],
  falkenstein: ['DE', 'Falkenstein', 'فالکنشتاین'],
  berlin: ['DE', 'Berlin', 'برلین'],
  london: ['GB', 'London', 'لندن'],
  'new york': ['US', 'New York', 'نیویورک'],
  'los angeles': ['US', 'Los Angeles', 'لس‌آنجلس'],
  paris: ['FR', 'Paris', 'پاریس'],
  stockholm: ['SE', 'Stockholm', 'استکهلم'],
  helsinki: ['FI', 'Helsinki', 'هلسینکی'],
  istanbul: ['TR', 'Istanbul', 'استانبول'],
  dubai: ['AE', 'Dubai', 'دبی'],
  singapore: ['SG', 'Singapore', 'سنگاپور'],
  tokyo: ['JP', 'Tokyo', 'توکیو'],
  tehran: ['IR', 'Tehran', 'تهران'],
  tabriz: ['IR', 'Tabriz', 'تبریز'],
  shiraz: ['IR', 'Shiraz', 'شیراز'],
};

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export interface CategoryRuleItem {
  id: string;
  categorySlug: string;
  nameFa: string;
  nameEn: string;
  subtitleFa: string | null;
  subtitleEn: string | null;
  matchType: 'group_id' | 'compound_flags' | 'regex';
  matchValue: string;
  priority: number;
  sortOrder: number;
  isActive: boolean;
}

export interface RawServerSample {
  groupId: number;
  protocol: 'vless' | 'shadowsocks' | 'wireguard';
  section: 'outbounds' | 'endpoints';
  rawTag: string;
}

export interface NormalizedServerItem {
  id: string;
  labelEn: string;
  labelFa: string;
  cityEn: string;
  cityFa: string;
  countryCode: string;
  countryEn: string;
  countryFa: string;
  flag: string | null;
  iconType: 'flag' | 'shield';
  subtitleFa: string | null;
  subtitleEn: string | null;
  categories: string[];
  section: 'outbounds' | 'endpoints';
}

export interface VisibleCategory {
  slug: string;
  nameFa: string;
  nameEn: string;
  subtitleFa: string | null;
  subtitleEn: string | null;
  count: number;
}

export interface NormalizedCatalogResult {
  categories: VisibleCategory[];
  servers: NormalizedServerItem[];
}

export const DEFAULT_CATEGORY_RULES: CategoryRuleItem[] = [
  {
    id: 'rule-disruption',
    categorySlug: 'disruption',
    nameFa: 'اختلال',
    nameEn: 'Disruption',
    subtitleFa: null,
    subtitleEn: null,
    matchType: 'compound_flags',
    matchValue: '2',
    priority: 100,
    sortOrder: 2,
    isActive: true,
  },
  {
    id: 'rule-iran',
    categorySlug: 'iran',
    nameFa: 'ایران',
    nameEn: 'Iran',
    subtitleFa: IRAN_SUBTITLE_FA,
    subtitleEn: IRAN_SUBTITLE_EN,
    matchType: 'group_id',
    matchValue: '6',
    priority: 95,
    sortOrder: 4,
    isActive: true,
  },
  {
    id: 'rule-gaming',
    categorySlug: 'gaming',
    nameFa: 'گیمینگ',
    nameEn: 'Gaming',
    subtitleFa: null,
    subtitleEn: null,
    matchType: 'group_id',
    matchValue: '7',
    priority: 90,
    sortOrder: 3,
    isActive: true,
  },
  {
    id: 'rule-streaming',
    categorySlug: 'streaming',
    nameFa: 'استریم',
    nameEn: 'Streaming',
    subtitleFa: null,
    subtitleEn: null,
    matchType: 'regex',
    matchValue: '\\b(stream|streaming|netflix|youtube|disney)\\b',
    priority: 80,
    sortOrder: 5,
    isActive: true,
  },
];

function toPersianDigits(num: number): string {
  return String(num).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

function fnv1aHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export function stripIranFlag(text: string): string {
  return text.split(IRAN_FLAG).join('');
}

export function extractFlags(rawTag: string): string[] {
  return rawTag.match(FLAG_RE) ?? [];
}

function flagToCountryCode(flag: string): string | null {
  const cps = Array.from(flag).map((c) => c.codePointAt(0) ?? 0);
  if (cps.length !== 2) return null;
  const a = cps[0] - 0x1f1e6;
  const b = cps[1] - 0x1f1e6;
  if (a >= 0 && a < 26 && b >= 0 && b < 26) {
    return String.fromCharCode(65 + a) + String.fromCharCode(65 + b);
  }
  return null;
}

export function countryCodeToFlag(code: string): string | null {
  const clean = code.trim().toUpperCase();
  if (clean.length !== 2 || !/^[A-Z]{2}$/.test(clean) || clean === 'IR') {
    return null;
  }
  return (
    String.fromCodePoint(0x1f1e6 + clean.charCodeAt(0) - 65) +
    String.fromCodePoint(0x1f1e6 + clean.charCodeAt(1) - 65)
  );
}

export function computeStableServerId(groupId: number, rawTag: string, protocol: string): string {
  const canonical = rawTag.trim().replace(/\s+/g, ' ').toLowerCase();
  return `srv_${fnv1aHex(`pp-v1:${groupId}:${protocol.toLowerCase()}:${canonical}`)}`;
}

function deriveLocation(rawTag: string, groupId: number): [string, string, string, string, string] {
  if (groupId === 6) {
    const low = rawTag.toLowerCase();
    for (const [kw, [cc, cEn, cFa]] of Object.entries(CITY_KEYWORDS)) {
      if (cc === 'IR' && low.includes(kw)) {
        return ['IR', 'Iran', 'ایران', cEn, cFa];
      }
    }
    return ['IR', 'Iran', 'ایران', 'Tehran', 'تهران'];
  }

  const flags = extractFlags(rawTag);
  const nonIranFlags = flags.filter((f) => f !== IRAN_FLAG);

  const cleaned = stripIranFlag(rawTag)
    .replace(FLAG_RE, ' ')
    .replace(BRAND_STRIP_RE, ' ')
    .replace(/[^a-zA-Z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  let countryCode: string | null = null;
  let cityEn: string | null = null;
  let cityFa: string | null = null;

  for (const [kw, [cc, cEn, cFa]] of Object.entries(CITY_KEYWORDS)) {
    if (cc === 'IR') continue;
    if (new RegExp(`\\b${kw}\\b`, 'i').test(cleaned)) {
      countryCode = cc;
      cityEn = cEn;
      cityFa = cFa;
      break;
    }
  }

  if (!countryCode && nonIranFlags.length > 0) {
    const cc = flagToCountryCode(nonIranFlags[0]);
    if (cc && cc !== 'IR') countryCode = cc;
  }

  if (countryCode && COUNTRY_INFO[countryCode]) {
    const info = COUNTRY_INFO[countryCode];
    return [
      countryCode,
      info.name_en,
      info.name_fa,
      cityEn ?? info.default_city_en,
      cityFa ?? info.default_city_fa,
    ];
  }

  const safeWords = cleaned.replace(FUN_WORDS_RE, ' ').replace(/\s+/g, ' ').trim();
  const fallbackCity =
    safeWords && safeWords.length <= 24
      ? safeWords.replace(/\b\w/g, (m) => m.toUpperCase())
      : 'Global';
  return ['ZZ', 'Global', 'جهانی', fallbackCity, fallbackCity === 'Global' ? 'جهانی' : fallbackCity];
}

export function normalizeServerSamples(
  samples: RawServerSample[],
  rules: CategoryRuleItem[],
  allowedGroupIds?: number[]
): NormalizedCatalogResult {
  const allowed = allowedGroupIds ? new Set(allowedGroupIds) : null;
  const activeRules = [...rules]
    .filter((r) => r.isActive)
    .sort((a, b) => b.priority - a.priority || a.sortOrder - b.sortOrder);

  const counters = new Map<string, number>();
  const servers: NormalizedServerItem[] = [];
  const seenIds = new Set<string>();

  for (const sample of samples) {
    if (allowed && !allowed.has(sample.groupId)) continue;
    const rawTag = sample.rawTag.trim();
    if (!rawTag) continue;

    const id = computeStableServerId(sample.groupId, rawTag, sample.protocol);
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const flags = extractFlags(rawTag);
    const matchedCats: string[] = [];

    for (const rule of activeRules) {
      let matched = false;
      if (rule.matchType === 'group_id') {
        matched = Number(rule.matchValue) === sample.groupId;
      } else if (rule.matchType === 'compound_flags') {
        const minFlags = Number(rule.matchValue) || 2;
        matched = flags.length >= minFlags;
      } else if (rule.matchType === 'regex') {
        try {
          matched = new RegExp(rule.matchValue, 'i').test(rawTag);
        } catch {
          matched = false;
        }
      }
      if (matched && !matchedCats.includes(rule.categorySlug)) {
        matchedCats.push(rule.categorySlug);
      }
    }

    const categories = ['all', ...matchedCats.filter((c) => c !== 'all')];
    const [cc, countryEn, countryFa, cityEn, cityFa] = deriveLocation(rawTag, sample.groupId);
    const isIran = sample.groupId === 6 || matchedCats.includes('iran') || cc === 'IR';
    const counterKey = `${cc}:${cityEn}:${isIran}`;
    const idx = (counters.get(counterKey) ?? 0) + 1;
    counters.set(counterKey, idx);

    const flag = isIran ? null : countryCodeToFlag(cc);

    servers.push({
      id,
      labelEn: stripIranFlag(`${cityEn} ${idx}`),
      labelFa: stripIranFlag(`${cityFa} ${toPersianDigits(idx)}`),
      cityEn: stripIranFlag(cityEn),
      cityFa: stripIranFlag(cityFa),
      countryCode: cc,
      countryEn,
      countryFa,
      flag,
      iconType: isIran || !flag ? 'shield' : 'flag',
      subtitleFa: isIran ? IRAN_SUBTITLE_FA : null,
      subtitleEn: isIran ? IRAN_SUBTITLE_EN : null,
      categories,
      section: sample.section,
    });
  }

  const counts = new Map<string, number>();
  for (const srv of servers) {
    for (const c of srv.categories) {
      counts.set(c, (counts.get(c) ?? 0) + 1);
    }
  }

  const metaMap = new Map<
    string,
    { slug: string; nameFa: string; nameEn: string; subtitleFa: string | null; subtitleEn: string | null; sortOrder: number }
  >([
    ['all', { slug: 'all', nameFa: 'همه', nameEn: 'All', subtitleFa: null, subtitleEn: null, sortOrder: 1 }],
  ]);

  for (const r of activeRules) {
    metaMap.set(r.categorySlug, {
      slug: r.categorySlug,
      nameFa: r.nameFa,
      nameEn: r.nameEn,
      subtitleFa: r.subtitleFa,
      subtitleEn: r.subtitleEn,
      sortOrder: r.sortOrder,
    });
  }

  const visibleCategories: VisibleCategory[] = Array.from(metaMap.values())
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((m) => ({
      slug: m.slug,
      nameFa: m.nameFa,
      nameEn: m.nameEn,
      subtitleFa: m.subtitleFa,
      subtitleEn: m.subtitleEn,
      count: counts.get(m.slug) ?? 0,
    }))
    .filter((c) => c.count > 0);

  return {
    categories: visibleCategories,
    servers,
  };
}
