'use client';

import {useState, type ComponentProps} from 'react';
import {VStack, HStack} from '@astryxdesign/core/Layout';
import {Grid} from '@astryxdesign/core/Grid';
import {Text} from '@astryxdesign/core/Text';
import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Link} from '@astryxdesign/core/Link';
import {List, ListItem} from '@astryxdesign/core/List';
import {Table, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Tab, TabList} from '@astryxdesign/core/TabList';
import {formatDate, formatINR, formatPhone} from '@/domain';
import type {PaymentRow} from '@/server/store/receipts';
import {ActionButton, PageHeader, SectionCard, StatTile} from '../ui';
import {Claims} from './Claims';
import {DayClose} from './DayClose';
import {ReceiptList} from './ReceiptList';

type Def = {id: string; name: string; grade: string; guardianName: string; phone: string; overdue: number; oldestDue: string; daysLate: number; canMessage: boolean; remindersOff: boolean; lastReminder: string};
type Up = {id: string; studentId: string; name: string; dueDate: string; outstanding: number; status: string};
type Old = {id: string; studentId: string; name: string; guardianName: string; phone: string; amount: number; remindersOn: boolean};
type DuesProps = {isOwner: boolean; graceDays: number; lateFee: number; defaulters: Def[]; upcoming: Up[]; old: Old[]};
type TabName = 'dues' | 'payments' | 'claims' | 'day';

/** Dues from before ClassNest. They stay silent until the owner has checked them and starts the reminders. */
function OldDues({rows, isOwner, graceDays, lateFee}: {rows: Old[]; isOwner: boolean; graceDays: number; lateFee: number}) {
  const waiting = rows.filter(r => !r.remindersOn);
  const total = formatINR(waiting.reduce((s, r) => s + r.amount, 0));
  const late = lateFee > 0 ? ` A late fee of ${formatINR(lateFee)} is added to each one that is more than ${graceDays} days late.` : '';
  return (
    <SectionCard
      title="Old dues from your import"
      actions={
        waiting.length > 0 && isOwner ? (
          <ActionButton
            label="Start reminders"
            action="start-old-dues"
            confirmText={`Start fee reminders for ${waiting.length} students who owe ${total}?${late}`}
            done={r => `Reminders are on for ${r.students} students (${r.total})`}
          />
        ) : undefined
      }>
      <VStack gap={3}>
        {waiting.length > 0 && <Text color="secondary">{`${total} from ${waiting.length} students. Check the amounts first. No parent gets a reminder and no late fee is added until ${isOwner ? 'you press' : 'the owner presses'} Start reminders.`}</Text>}
        <List hasDividers density="compact">
          {rows.map(r => (
            <ListItem key={r.id} label={<Link href={`/app/students/${r.studentId}`}>{r.name}</Link>} description={`${r.guardianName}, ${formatPhone(r.phone)}`} endContent={<Text weight="semibold">{formatINR(r.amount)}</Text>} />
          ))}
        </List>
      </VStack>
    </SectionCard>
  );
}

function Dues({isOwner, graceDays, lateFee, defaulters, upcoming, old}: DuesProps) {
  const total = defaulters.reduce((s, d) => s + d.overdue, 0);
  const defCols: TableColumn<Def>[] = [
    {key: 'name', header: 'Student', width: proportional(3), renderCell: r => <VStack gap={0.5}><Link href={`/app/students/${r.id}`}>{r.name}</Link><Text type="supporting" color="secondary">{r.grade}</Text></VStack>},
    {key: 'guardian', header: 'Guardian', width: proportional(3), renderCell: r => <VStack gap={0.5}><Text>{r.guardianName}</Text><Link href={`tel:${r.phone}`}>{formatPhone(r.phone)}</Link></VStack>},
    {key: 'overdue', header: 'Overdue', width: proportional(2), align: 'end', renderCell: r => <Text weight="semibold">{formatINR(r.overdue)}</Text>},
    {key: 'late', header: 'Late since', width: proportional(2), renderCell: r => <VStack gap={0.5}><Text>{formatDate(r.oldestDue)}</Text><Text type="supporting" color="secondary">{r.daysLate} days</Text></VStack>},
    {key: 'last', header: 'Last auto reminder prepared', width: proportional(2), renderCell: r => <Text type="supporting">{r.lastReminder || '–'}</Text>},
    {
      key: 'act',
      header: 'Follow up',
      width: proportional(3),
      renderCell: r =>
        r.remindersOff ? (
          <Badge label="Old dues, reminders off" variant="neutral" />
        ) : r.canMessage ? (
          <ActionButton label="Prepare reminder" size="sm" action="remind" body={{studentId: r.id}} done={x => (x.prepared ? `Reminder for ${r.guardianName} is on the send list` : `Today's reminder for ${r.guardianName} is already on the send list, sent or skipped`)} />
        ) : (
          <HStack gap={1} vAlign="center"><Badge label="No WhatsApp consent" variant="neutral" /><Button label="Call" size="sm" href={`tel:${r.phone}`} variant="ghost" /></HStack>
        ),
    },
  ];
  const upCols: TableColumn<Up>[] = [
    {key: 'name', header: 'Student', width: proportional(3), renderCell: r => <Link href={`/app/students/${r.studentId}`}>{r.name}</Link>},
    {key: 'dueDate', header: 'Due', width: proportional(2), renderCell: r => formatDate(r.dueDate)},
    {key: 'outstanding', header: 'Amount', width: proportional(2), align: 'end', renderCell: r => formatINR(r.outstanding)},
  ];
  return (
    <VStack gap={6}>
      <VStack gap={3}>
        <Text color="secondary">{`Defaulters are students with an instalment more than ${graceDays} days overdue. A reminder is put on the send list 3 days before, on the due date, and 3 and 7 days after it: one a day for each family.`}</Text>
        <HStack gap={2} wrap="wrap">
          <ActionButton label="Prepare reminders for all defaulters" variant="primary" action="remind-all" done={r => `${r.sent} reminders are on the send list. ${r.skipped} families need a call (no WhatsApp consent)`} />
          <ActionButton label="Run scheduled reminders now" action="run-reminders" done={r => `${r.sent} reminders are on the send list, ${r.calls} families need a call, ${r.lateFees} late fees added`} />
        </HStack>
      </VStack>
      <Grid columns={{minWidth: 200, max: 3, repeat: 'fit'}} gap={4}>
        <StatTile label="Defaulters" value={String(defaulters.length)} />
        <StatTile label="Overdue amount" value={formatINR(total)} />
        <StatTile label="Due in next 14 days" value={formatINR(upcoming.reduce((s, u) => s + u.outstanding, 0))} sub={`${upcoming.length} instalments`} />
      </Grid>
      {old.length > 0 && <OldDues rows={old} isOwner={isOwner} graceDays={graceDays} lateFee={lateFee} />}
      <SectionCard title="Defaulter list">
        <Table data={defaulters} columns={defCols} idKey="id" density="compact" emptyState={<Text color="secondary">No defaulters. Every fee is within the grace period.</Text>} />
      </SectionCard>
      <SectionCard title="Upcoming dues (14 days)">
        <Table data={upcoming} columns={upCols} idKey="id" density="compact" emptyState={<Text color="secondary">Nothing due soon.</Text>} />
      </SectionCard>
    </VStack>
  );
}

export function Fees({dues, payments, claims, day}: {dues: DuesProps; payments: PaymentRow[]; claims: ComponentProps<typeof Claims>; day: ComponentProps<typeof DayClose>}) {
  const [tab, setTab] = useState<TabName>('dues');
  return (
    <VStack gap={6}>
      <PageHeader title="Fees" description="To record a payment, open the student." actions={<Button label="Find the student" href="/app/students" />} />
      <TabList value={tab} onChange={v => setTab(v as TabName)} hasDivider>
        <Tab value="dues" label="Dues" />
        <Tab value="payments" label="Payments" />
        <Tab value="claims" label={claims.pending.length > 0 ? `Claims (${claims.pending.length})` : 'Claims'} />
        <Tab value="day" label="Day close" />
      </TabList>
      {tab === 'dues' && <Dues {...dues} />}
      {tab === 'payments' && (
        <SectionCard title="Latest payments">
          <Text color="secondary">{`The newest 50. Older ones are on the page of the student. A receipt is never changed or deleted: ${dues.isOwner ? 'you' : 'only the owner'} can cancel it with a reason.`}</Text>
          <ReceiptList rows={payments} isOwner={dues.isOwner} hasStudent />
        </SectionCard>
      )}
      {tab === 'claims' && <Claims {...claims} />}
      {tab === 'day' && <DayClose {...day} />}
    </VStack>
  );
}
