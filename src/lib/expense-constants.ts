export const EXPENSE_CATEGORIES = [
  "app",
  "tool",
  "ia",
  "domain",
  "salary",
  "freelancer",
  "chargeback-fee",
  "credit",
  "other",
] as const;

export const EXPENSE_FREQUENCIES = ["one-time", "monthly", "yearly"] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type ExpenseFrequency = (typeof EXPENSE_FREQUENCIES)[number];

const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  app: "App Shopify",
  tool: "Tool",
  ia: "IA / Criativos",
  domain: "Domain",
  salary: "Salary",
  freelancer: "Freelancer",
  "chargeback-fee": "Chargeback fee",
  credit: "Credit / extra income (e.g. Google Ads)",
  other: "Other",
};

const FREQUENCY_LABELS: Record<ExpenseFrequency, string> = {
  "one-time": "One-off",
  monthly: "Monthly",
  yearly: "Yearly",
};

export function expenseCategoryLabel(c: ExpenseCategory): string {
  return CATEGORY_LABELS[c] ?? c;
}

export function expenseFrequencyLabel(f: ExpenseFrequency): string {
  return FREQUENCY_LABELS[f] ?? f;
}
