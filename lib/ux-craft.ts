import { toPersianDigits } from './paywall-plans';

export type HapticKind = 'tap' | 'selection' | 'success' | 'warning';

const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 10,
  selection: 7,
  success: [14, 42, 22],
  warning: [22, 48, 22],
};

/**
 * Tactile haptic feedback helper for touch-first mobile browsers & Android WebViews.
 * Safely no-ops on desktop / unsupported browsers without throwing.
 */
export function triggerHaptic(kind: HapticKind = 'tap'): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return false;
  }
  try {
    return Boolean(navigator.vibrate(HAPTIC_PATTERNS[kind]));
  } catch {
    return false;
  }
}

export interface HandshakeStage {
  id: 'route' | 'encrypt' | 'secured';
  stepNumber: 1 | 2 | 3;
  delayMs: number;
  labelFa: string;
  labelEn: string;
  detailFa: string;
  detailEn: string;
}

/**
 * Deterministic 3-stage VPN security handshake sequence ("Labor Illusion" + clear feedback
 * instead of a generic spinner). Total duration ~1.18s feels crisp, intentional, and trustworthy.
 */
export const CONNECTION_HANDSHAKE_STAGES: readonly HandshakeStage[] = [
  {
    id: 'route',
    stepNumber: 1,
    delayMs: 0,
    labelFa: '۱. انتخاب کم‌ترین پینگ...',
    labelEn: '1. Selecting lowest-ping route...',
    detailFa: 'بررسی کیفیت مسیر و عبور از اختلال',
    detailEn: 'Measuring route latency & jitter',
  },
  {
    id: 'encrypt',
    stepNumber: 2,
    delayMs: 390,
    labelFa: '۲. دست‌دهی رمزنگاری Reality...',
    labelEn: '2. Handshaking Reality encryption...',
    detailFa: 'ایجاد کلید نشست اختصاصی VLESS',
    detailEn: 'Establishing VLESS session keys',
  },
  {
    id: 'secured',
    stepNumber: 3,
    delayMs: 820,
    labelFa: '۳. تأیید تونل و محافظت IP...',
    labelEn: '3. Verifying encrypted tunnel...',
    detailFa: 'مخفی‌سازی IP و فعال‌سازی DNS امن',
    detailEn: 'Masking IP & activating Secure DNS',
  },
] as const;

export const HANDSHAKE_TOTAL_DURATION_MS = 1180;

export interface EmailValidationResult {
  valid: boolean;
  reason: 'ok' | 'empty' | 'missing_at' | 'missing_domain' | 'invalid_format';
  message: string | null;
}

/**
 * Actionable email validation (Wyatt Mistake #5: never show vague "Invalid input" errors;
 * always explain exactly what is missing and give a concrete example).
 */
export function validateEmailDetailed(rawEmail: string, isFa: boolean): EmailValidationResult {
  const email = rawEmail.trim();
  if (!email) {
    return {
      valid: false,
      reason: 'empty',
      message: isFa
        ? 'نشانی ایمیل را وارد کنید تا کد تأیید ۶ رقمی برایتان ارسال شود.'
        : 'Enter your email address so we can send your 6-digit code.',
    };
  }
  if (!email.includes('@')) {
    return {
      valid: false,
      reason: 'missing_at',
      message: isFa
        ? 'نشانی ایمیل باید شامل علامت @ باشد (مثلاً name@gmail.com).'
        : 'Include an "@" symbol in your email (e.g. name@gmail.com).',
    };
  }
  const parts = email.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1] || !parts[1].includes('.')) {
    return {
      valid: false,
      reason: 'missing_domain',
      message: isFa
        ? 'دامنه ایمیل کامل نیست؛ پسوند را بررسی کنید (مثلاً gmail.com).'
        : 'Add a full domain after "@" (for example, gmail.com).',
    };
  }
  const domainParts = parts[1].split('.');
  const tld = domainParts[domainParts.length - 1];
  if (/\s/.test(email) || !tld || tld.length < 2) {
    return {
      valid: false,
      reason: 'invalid_format',
      message: isFa
        ? 'فرمت ایمیل معتبر نیست؛ فاصله اضافی را پاک کنید (مثلاً name@gmail.com).'
        : 'Remove spaces and check the domain ending (e.g. name@gmail.com).',
    };
  }
  return {
    valid: true,
    reason: 'ok',
    message: null,
  };
}

/**
 * Formats numbers in Persian prose using Persian digits (۰-۹) while preserving
 * crisp Western digits in English mode.
 */
export function localizeNumber(value: number | string, isFa: boolean): string {
  return isFa ? toPersianDigits(value) : String(value);
}

/**
 * Pure helper determining whether Locations filter/sort controls differ from default
 * so a one-tap "Reset" affordance appears (Wyatt Mistake #11).
 */
export function hasActiveLocationFilters(
  category: 'all' | 'gaming' | 'fav' | 'iran',
  sortMode: 'popular' | 'ping' | 'alpha'
): boolean {
  return category !== 'all' || sortMode !== 'popular';
}
