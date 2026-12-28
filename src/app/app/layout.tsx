import { StaffShell } from "@/components/StaffShell";
import { pageCtx } from "@/server/context";
import { getOrg, pendingClaimCount, toSendCount } from "@/server/store";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await pageCtx();
  const isTeacher = ctx.role === "teacher";
  const [org, toSend, claims] = await Promise.all([getOrg(ctx.db, ctx.orgId), isTeacher ? 0 : toSendCount(ctx), isTeacher ? 0 : pendingClaimCount(ctx)]);
  return (
    <StaffShell org={org.name} user={ctx.name} role={ctx.role} isDemo={org.isDemo} toSend={toSend} claims={claims}>
      {children}
    </StaffShell>
  );
}
