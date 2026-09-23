import { NextResponse } from "next/server";
import { resolvePortfolioWorkspaceIds } from "@/lib/portfolio-metrics";
import { getCachedPortfolioSummary } from "@/lib/portfolio-summary-cache";
import { parseFreshParam } from "@/lib/request-fresh";
import {
  authErrorResponse,
  requireUser,
} from "@/lib/require-auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const params = new URL(request.url).searchParams;
    const portfolio = params.get("portfolio");
    if (!portfolio) {
      return NextResponse.json(
        { error: "Missing portfolio parameter." },
        { status: 400 },
      );
    }

    const ids = await resolvePortfolioWorkspaceIds(user.id, portfolio);
    if (ids.length < 2) {
      return NextResponse.json(
        {
          error:
            "Select at least 2 workspaces for the consolidated view.",
        },
        { status: 400 },
      );
    }

    const periodInput = {
      period: params.get("period"),
      from: params.get("from"),
      to: params.get("to"),
      dates: params.get("dates"),
    };

    const summary = await getCachedPortfolioSummary(
      user.id,
      user.workspaceId,
      portfolio,
      periodInput,
      ids,
      { fresh: parseFreshParam(params) },
    );

    if (!summary) {
      return NextResponse.json(
        { error: "Portfolio view unavailable." },
        { status: 400 },
      );
    }

    return NextResponse.json(summary, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return authErrorResponse(e);
  }
}
