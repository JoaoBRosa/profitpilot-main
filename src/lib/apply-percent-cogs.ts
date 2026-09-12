import "server-only";
import type { Types } from "mongoose";
import { Order } from "@/models/Order";
import { isValidCogsPercent } from "@/lib/cogs-percent";

/**
 * Aplica COGS = % da receita bruta (net + reembolsos) às encomendas da loja.
 * Encomendas com COGS manual por encomenda ficam de fora.
 */
export async function applyRevenuePercentCogsToStoreOrders(
  storeId: Types.ObjectId | string,
  cogsPercent: number | null | undefined,
): Promise<void> {
  if (!isValidCogsPercent(cogsPercent)) return;
  const pct = cogsPercent / 100;

  await Order.updateMany(
    {
      storeId,
      $or: [{ manualCogs: null }, { manualCogs: { $exists: false } }],
    },
    [
      {
        $set: {
          cogs: {
            $round: [
              {
                $multiply: [
                  {
                    $add: [
                      { $ifNull: ["$netRevenue", 0] },
                      { $ifNull: ["$refunded", 0] },
                    ],
                  },
                  pct,
                ],
              },
              2,
            ],
          },
          "amountsBase.cogs": {
            $round: [
              {
                $multiply: [
                  {
                    $add: [
                      {
                        $ifNull: [
                          "$amountsBase.netRevenue",
                          { $ifNull: ["$netRevenue", 0] },
                        ],
                      },
                      {
                        $ifNull: [
                          "$amountsBase.refunded",
                          { $ifNull: ["$refunded", 0] },
                        ],
                      },
                    ],
                  },
                  pct,
                ],
              },
              2,
            ],
          },
        },
      },
    ],
  );
}
