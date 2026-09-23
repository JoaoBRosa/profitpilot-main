export const OTHER_INCOME_CATEGORIES = [
  "ads-credit",
  "supplier",
  "affiliate",
  "interest",
  "other",
] as const;

export type OtherIncomeCategory = (typeof OTHER_INCOME_CATEGORIES)[number];

const CATEGORY_LABELS: Record<OtherIncomeCategory, string> = {
  "ads-credit": "Ad credit",
  supplier: "Supplier / refund",
  affiliate: "Affiliates",
  interest: "Interest",
  other: "Other",
};

export function otherIncomeCategoryLabel(c: OtherIncomeCategory): string {
  return CATEGORY_LABELS[c] ?? c;
}
