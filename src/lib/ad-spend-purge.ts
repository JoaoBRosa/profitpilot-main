import "server-only";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { ManualAdSpend } from "@/models/ManualAdSpend";
import { AdCampaignDay } from "@/models/AdCampaignDay";
import { DailyMetric } from "@/models/DailyMetric";

export type AdSpendPurgeCounts = {
  manualAdSpend: number;
  adCampaignDays: number;
  dailyMetricRows: number;
};

/**
 * Removes every ad-spend number for a workspace: daily manual spend/CTR,
 * leftover API campaign-day spend, and ad-spend fields on daily snapshots.
 * Orders, COGS, sessions, and other P&L lines are left alone.
 */
export async function purgeWorkspaceAdSpend(
  workspaceId: string,
): Promise<AdSpendPurgeCounts> {
  await connectToDatabase();
  const wsOid = new mongoose.Types.ObjectId(workspaceId);

  const [manual, campaigns, snapshots] = await Promise.all([
    ManualAdSpend.deleteMany({ workspaceId: wsOid }),
    AdCampaignDay.deleteMany({ workspaceId: wsOid }),
    DailyMetric.updateMany({ workspaceId: wsOid }, [
      {
        $set: {
          netProfit: {
            $add: ["$netProfit", { $ifNull: ["$adSpend", 0] }],
          },
          adSpend: 0,
          adSpendMeta: 0,
          adSpendGoogle: 0,
          adSpendTiktok: 0,
          roas: null,
          poas: null,
        },
      },
      {
        $set: {
          margin: {
            $cond: [
              { $gt: ["$revenue", 0] },
              {
                $multiply: [{ $divide: ["$netProfit", "$revenue"] }, 100],
              },
              0,
            ],
          },
        },
      },
    ]),
  ]);

  return {
    manualAdSpend: manual.deletedCount,
    adCampaignDays: campaigns.deletedCount,
    dailyMetricRows: snapshots.modifiedCount,
  };
}
