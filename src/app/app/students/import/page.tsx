import { istDateKey } from "@/domain";
import { ImportStudents } from "@/components/app/ImportStudents";
import { pageCtx } from "@/server/context";
import { getOrg, listBatches, listImports } from "@/server/store";

export const metadata = { title: "Import students" };

export default async function ImportPage() {
  const ctx = await pageCtx("owner", "staff");
  const [org, batches, past] = await Promise.all([getOrg(ctx.db, ctx.orgId), listBatches(ctx.db, ctx.orgId), listImports(ctx)]);
  return (
    <ImportStudents
      isDemo={org.isDemo}
      today={istDateKey(ctx.now)}
      batches={batches.map((b) => ({ id: b.id, name: b.name }))}
      past={past.map((p) => ({ id: p.id, fileName: p.fileName, created: p.createdCount, status: p.status, canUndo: p.canUndo, toAsk: p.toAsk, at: p.createdAt.getTime() }))}
    />
  );
}
