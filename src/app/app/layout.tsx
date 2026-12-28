import { StaffShell } from "@/components/StaffShell";
import { pageCtx } from "@/server/context";
import { getOrg, toSendCount } from "@/server/store";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await pageCtx();
  const [org, toSend] = await Promise.all([getOrg(ctx.db, ctx.orgId), ctx.role === "teacher" ? 0 : toSendCount(ctx)]);
  return (
    <StaffShell org={org.name} user={ctx.name} role={ctx.role} isDemo={org.isDemo} toSend={toSend}>
      {children}
    </StaffShell>
  );
}
