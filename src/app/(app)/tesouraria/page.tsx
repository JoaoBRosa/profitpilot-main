import type { Metadata } from "next";
import { TreasuryClient } from "./treasury-client";

export const metadata: Metadata = { title: "Cash" };
export const dynamic = "force-dynamic";

export default function CashPage() {
  return <TreasuryClient />;
}
