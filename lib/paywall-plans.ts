export type SubscriptionPlanId = 'monthly' | 'quarterly' | 'yearly';

export interface SubscriptionPlanSpec {
  id: SubscriptionPlanId;
  months: number;
  days: number;
  priceToman: number;
  /** Strikethrough anchor price based on monthly rate * months (null for 1-month baseline) */
  anchorPriceToman: number | null;
  /** Exact percentage saved vs monthly baseline (0 for 1-month) */
  savingsPercent: number;
  /** Equivalent monthly cost in Toman (rounded to nearest 1,000) */
  monthlyEquivalentToman: number;
  /** Equivalent daily cost in Toman (rounded to nearest 100 for clean pocket-change framing) */
  dailyEquivalentToman: number;
  isBestValue: boolean;
  isPopular: boolean;
}

export const DEFAULT_RECOMMENDED_PLAN_ID: SubscriptionPlanId = 'yearly';

const BASE_PRICING: Record<1 | 2, Record<SubscriptionPlanId, number>> = {
  1: {
    monthly: 180_000,
    quarterly: 450_000,
    yearly: 1_390_000,
  },
  2: {
    monthly: 290_000,
    quarterly: 740_000,
    yearly: 2_290_000,
  },
};

const PLAN_DURATIONS: Record<SubscriptionPlanId, { months: number; days: number }> = {
  monthly: { months: 1, days: 30 },
  quarterly: { months: 3, days: 90 },
  yearly: { months: 12, days: 365 },
};

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}

export function formatNumberWithCommas(value: number, isFa: boolean): string {
  const formatted = Math.round(value).toLocaleString('en-US');
  return isFa ? toPersianDigits(formatted) : formatted;
}

export function formatToman(value: number, isFa: boolean): string {
  const num = formatNumberWithCommas(value, isFa);
  return isFa ? `${num} تومان` : `${num} Toman`;
}

export function formatDailyPocketPrice(dailyToman: number, isFa: boolean): string {
  const num = formatNumberWithCommas(dailyToman, isFa);
  return isFa ? `فقط روزی ${num} تومان` : `Just ${num} Toman/day`;
}

export function formatMonthlyEquivalent(monthlyToman: number, isFa: boolean): string {
  const thousands = Math.round(monthlyToman / 1000);
  if (isFa) {
    return `ماهی ${toPersianDigits(thousands)} هزار`;
  }
  return `${thousands}k / mo`;
}

/**
 * Pure deterministic paywall pricing & anchoring engine:
 * Computes strikethrough anchor prices, savings percentages, monthly equivalents,
 * and daily pocket-change framing for 1-user and 2-user tiers.
 */
export function getSubscriptionPlans(users: 1 | 2): SubscriptionPlanSpec[] {
  const pricing = BASE_PRICING[users];
  const monthlyRate = pricing.monthly;

  const order: SubscriptionPlanId[] = ['yearly', 'quarterly', 'monthly'];

  return order.map((id) => {
    const { months, days } = PLAN_DURATIONS[id];
    const priceToman = pricing[id];
    const anchorPriceToman = months > 1 ? monthlyRate * months : null;
    const savingsPercent =
      anchorPriceToman && anchorPriceToman > priceToman
        ? Math.round(((anchorPriceToman - priceToman) / anchorPriceToman) * 100)
        : 0;
    const monthlyEquivalentToman = Math.round(priceToman / months / 1000) * 1000;
    const dailyEquivalentToman = Math.round(priceToman / days / 100) * 100;

    return {
      id,
      months,
      days,
      priceToman,
      anchorPriceToman,
      savingsPercent,
      monthlyEquivalentToman,
      dailyEquivalentToman,
      isBestValue: id === 'yearly',
      isPopular: id === 'quarterly',
    };
  });
}

export function getPlanLabels(
  plan: SubscriptionPlanSpec,
  isFa: boolean
): {
  shortTitle: string;
  title: string;
  duration: string;
  badge: string | null;
} {
  if (plan.id === 'yearly') {
    return {
      shortTitle: isFa ? '۱ ساله' : '1-Year',
      title: isFa ? 'یک‌ساله نامحدود' : '1-Year Unlimited',
      duration: isFa ? '۳۶۵ روز · حجم نامحدود' : '365 days · Unlimited',
      badge: isFa
        ? `به‌صرفه‌ترین · ${toPersianDigits(plan.savingsPercent)}٪ تخفیف`
        : `Best Value · Save ${plan.savingsPercent}%`,
    };
  }
  if (plan.id === 'quarterly') {
    return {
      shortTitle: isFa ? '۳ ماهه' : '3-Month',
      title: isFa ? '۳ ماهه نامحدود' : '3-Month Unlimited',
      duration: isFa ? '۹۰ روز · حجم نامحدود' : '90 days · Unlimited',
      badge: isFa
        ? `محبوب‌ترین · ${toPersianDigits(plan.savingsPercent)}٪ تخفیف`
        : `Popular · Save ${plan.savingsPercent}%`,
    };
  }
  return {
    shortTitle: isFa ? '۱ ماهه' : '1-Month',
    title: isFa ? 'یک‌ماهه نامحدود' : '1-Month Unlimited',
    duration: isFa ? '۳۰ روز · حجم نامحدود' : '30 days · Unlimited',
    badge: null,
  };
}
