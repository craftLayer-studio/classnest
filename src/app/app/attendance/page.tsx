import { pageCtx } from "@/server/context";
import { getOrg, todayBoard } from "@/server/store";
import { AttendanceBoard } from "@/components/app/AttendanceBoard";

export const metadata = { title: "Attendance" };

export default async function AttendancePage() {
  const ctx = await pageCtx();
  const org = await getOrg(ctx.db, ctx.orgId);
  const board = await todayBoard(ctx);
  return <AttendanceBoard board={board} alertMode={org.alertMode} entranceUrl={`${ctx.baseUrl}/q/${org.entranceToken}`} isDemo={org.isDemo} isTeacher={ctx.role === "teacher"} />;
}
