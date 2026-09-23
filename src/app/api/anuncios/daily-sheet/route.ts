import { NextResponse } from "next/server";
import { buildStoreDailySheet } from "@/lib/metrics";
import { addDays, formatDateInput, startOfDay } from "@/lib/period";
import { importUsdAdSpendSheetForStore } from "@/lib/import-usd-ad-spend-sheet";
import {
  authErrorResponse,
  requireUser,
  requireWorkspaceStore,
} from "@/lib/require-auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const params = new URL(request.url).searchParams;
    const storeId = params.get("store")?.trim();
    if (!storeId) {
      return NextResponse.json({ error: "Loja em falta." }, { status: 400 });
    }
    await requireWorkspaceStore(user, storeId, { activeOnly: true });

    const today = formatDateInput(startOfDay(new Date()));
    const defaultFrom = formatDateInput(addDays(startOfDay(new Date()), -29));
    const from = params.get("from")?.trim() || defaultFrom;
    const to = params.get("to")?.trim() || today;

    const canEdit = ["owner", "admin", "editor"].includes(user.role);
    if (canEdit) {
      await importUsdAdSpendSheetForStore({
        workspaceId: user.workspaceId,
        storeId,
        userId: user.id,
      });
    }

    const sheet = await buildStoreDailySheet(
      user.workspaceId,
      storeId,
      from <= to ? from : to,
      from <= to ? to : from,
    );
    if (!sheet) {
      return NextResponse.json({ error: "Loja não encontrada." }, { status: 404 });
    }

    return NextResponse.json(
      { ...sheet, canEdit },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return authErrorResponse(e);
  }
}
