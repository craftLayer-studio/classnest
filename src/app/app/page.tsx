import { pageCtx } from "@/server/context";
import { getOrg, ownerDashboard } from "@/server/store";
import { Dashboard } from "@/components/app/Dashboard";

export const metadata = { title: "Owner dashboard" };

export default async function DashboardPage() {
  const ctx = await pageCtx("owner");
  const [org, data] = await Promise.all([getOrg(ctx.db, ctx.orgId), ownerDashboard(ctx)]);
  return <Dashboard data={data} isDemo={org.isDemo} />;
}
