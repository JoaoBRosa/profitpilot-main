import "server-only";
import { Store } from "@/models/Store";
import {
  ensureEuFeeSchedule,
  sortEuFeeSchedule,
  type EuFeeScheduleEntry,
} from "@/lib/eu-fee-schedule";

export async function persistStoreEuFeeSchedule(
  storeId: string,
  schedule: EuFeeScheduleEntry[],
): Promise<EuFeeScheduleEntry[]> {
  const sorted = sortEuFeeSchedule(schedule);
  await Store.updateOne(
    { _id: storeId },
    { $set: { euFeeSchedule: sorted } },
  );
  return sorted;
}

export function seedStoreEuFeeSchedule(store: {
  euFeeSchedule?: EuFeeScheduleEntry[] | null;
}): EuFeeScheduleEntry[] {
  return ensureEuFeeSchedule(store.euFeeSchedule);
}
