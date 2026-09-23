import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function loadEnv() {
  for (const name of [".env.local", ".env"]) {
    try {
      const raw = readFileSync(resolve(process.cwd(), name), "utf8");
      for (const line of raw.split("\n")) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const i = t.indexOf("=");
        if (i < 0) continue;
        const key = t.slice(0, i).trim();
        let val = t.slice(i + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (!process.env[key]) process.env[key] = val;
      }
      return;
    } catch {
      /* */
    }
  }
}
loadEnv();

const mongoose = (await import("mongoose")).default;
const { Store } = await import("@/models/Store");
const { importUsdAdSpendSheetForWorkspace } = await import(
  "@/lib/import-usd-ad-spend-sheet"
);

const uri = process.env.MONGODB_URI?.trim();
if (!uri) {
  console.error("Falta MONGODB_URI.");
  process.exit(1);
}

await mongoose.connect(uri);

const workspaceId = process.argv[2];
const storeFilter = process.argv[3];

const workspaces = workspaceId
  ? [{ _id: workspaceId }]
  : await mongoose.connection.db
      .collection("workspaces")
      .find({}, { projection: { _id: 1, name: 1 } })
      .toArray();

if (workspaces.length === 0) {
  const stores = await Store.find({ deletedAt: null }).select("workspaceId name").lean();
  const ids = [...new Set(stores.map((s) => String(s.workspaceId)))];
  console.log("Workspaces via stores:", ids);
  for (const id of ids) {
    const result = await importUsdAdSpendSheetForWorkspace({
      workspaceId: id,
      storeId: storeFilter,
    });
    console.log(JSON.stringify(result, null, 2));
  }
} else {
  for (const ws of workspaces) {
    const result = await importUsdAdSpendSheetForWorkspace({
      workspaceId: String(ws._id),
      storeId: storeFilter,
    });
    console.log(JSON.stringify({ workspaceId: String(ws._id), ...result }, null, 2));
  }
}

await mongoose.disconnect();
