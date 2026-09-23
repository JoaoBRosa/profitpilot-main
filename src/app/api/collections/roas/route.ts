import { NextResponse } from "next/server";
import { buildCollectionRoasReport } from "@/lib/collection-roas";
import { periodQueryFromSearchParams } from "@/lib/period";
import {
  authErrorResponse,
  requireUser,
  requireWorkspaceStore,
} from "@/lib/require-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 180;

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const params = new URL(request.url).searchParams;
    const storeId = params.get("store");
    if (!storeId) {
      return NextResponse.json({ error: "Store is missing." }, { status: 400 });
    }
    await requireWorkspaceStore(user, storeId, { activeOnly: true });

    const periodQs = periodQueryFromSearchParams(params);
    const periodParams = new URLSearchParams(periodQs);
    const refreshLandings = params.get("refresh") === "1";

    const data = await buildCollectionRoasReport(
      user.workspaceId,
      storeId,
      {
        period: periodParams.get("period"),
        from: periodParams.get("from"),
        to: periodParams.get("to"),
        dates: periodParams.get("dates"),
      },
      { refreshLandings },
    );

    return NextResponse.json(data);
  } catch (e) {
    return authErrorResponse(e);
  }
}
