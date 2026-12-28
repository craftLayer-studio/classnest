import { istDateKey } from "@/domain";
import { pageCtx } from "@/server/context";
import { dayCloseList, daySheet, defaulterList, feeOverview, getOrg, listClaims, openingDues } from "@/server/store";
import { Fees } from "@/components/app/Fees";

export const metadata = { title: "Fees" };

export default async function FeesPage() {
  const ctx = await pageCtx("owner", "staff");
  const today = istDateKey(ctx.now);
  const [defaulters, overview, org, old, claims, days] = await Promise.all([defaulterList(ctx), feeOverview(ctx), getOrg(ctx.db, ctx.orgId), openingDues(ctx), listClaims(ctx), dayCloseList(ctx)]);
  const sheet = days.openDays.includes(today) ? await daySheet(ctx, today) : null;
  return (
    <Fees
      dues={{
        isOwner: ctx.role === "owner",
        graceDays: org.graceDays,
        lateFee: org.lateFeePaise,
        old,
        defaulters: defaulters.map((d) => ({ id: d.studentId, name: d.name, grade: d.grade, guardianName: d.guardianName, phone: d.phone, overdue: d.overdue, oldestDue: d.oldestDue, daysLate: d.daysLate, canMessage: d.canMessage, remindersOff: d.remindersOff, lastReminder: d.lastReminder ?? "" })),
        upcoming: overview.upcoming.map((u, i) => ({ ...u, id: `${u.studentId}-${i}` })),
      }}
      payments={overview.recent}
      claims={{ ...claims, today }}
      day={{ sheet, openDays: days.openDays, closes: days.closes }}
    />
  );
}
