import mongoose, { Schema } from "mongoose";
import {
  EXPENSE_FREQUENCIES,
  type ExpenseFrequency,
} from "@/lib/expense-constants";
import {
  OTHER_INCOME_CATEGORIES,
  type OtherIncomeCategory,
} from "@/lib/other-income-constants";

export { OTHER_INCOME_CATEGORIES, EXPENSE_FREQUENCIES };
export type { OtherIncomeCategory, ExpenseFrequency as OtherIncomeFrequency };

/** Receitas extra (créditos, afiliados, reembolsos de fornecedor) — entram no P&L como lucro. */
const OtherIncomeSchema = new Schema(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
      index: true,
    },
    /** Vazio = receita ao nível do workspace (todas as lojas no consolidado). */
    storeId: {
      type: Schema.Types.ObjectId,
      ref: "Store",
      default: null,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: OTHER_INCOME_CATEGORIES,
      default: "other",
    },
    amount: { type: Number, required: true },
    currency: { type: String, default: "EUR" },
    /** Valor convertido para a moeda base do workspace. Sempre positivo. */
    amountBase: { type: Number, required: true },
    frequency: {
      type: String,
      enum: EXPENSE_FREQUENCIES,
      default: "one-time",
    },
    recurring: { type: Boolean, default: false },
    startDateKey: { type: String, required: true, index: true },
    endDateKey: { type: String, default: null },
    deletedAt: { type: Date, default: null, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

OtherIncomeSchema.index({ workspaceId: 1, storeId: 1, deletedAt: 1 });

export type OtherIncomeDoc = mongoose.InferSchemaType<typeof OtherIncomeSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const OtherIncome =
  (mongoose.models.OtherIncome as mongoose.Model<OtherIncomeDoc>) ||
  mongoose.model<OtherIncomeDoc>("OtherIncome", OtherIncomeSchema);
