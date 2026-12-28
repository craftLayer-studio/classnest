'use client';

import {useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import {VStack, HStack} from '@astryxdesign/core/Layout';
import {Grid} from '@astryxdesign/core/Grid';
import {Text} from '@astryxdesign/core/Text';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {DateInput} from '@astryxdesign/core/DateInput';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {Selector} from '@astryxdesign/core/Selector';
import {TextInput} from '@astryxdesign/core/TextInput';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {MetadataList, MetadataListItem} from '@astryxdesign/core/MetadataList';
import {Table, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {useToast} from '@astryxdesign/core/Toast';
import {addDays, attendancePercent, formatDate, formatINR, formatInstant, formatPhone, LANGUAGE_LABEL, LANGUAGES, PAYMENT_BACK_DAYS, PURPOSE_LABEL, type ConsentPurpose, type Language} from '@/domain';
import type {PaymentRow} from '@/server/store/receipts';
import {post} from '@/lib/api';
import {iso} from '@/lib/dates';
import {ActionButton, PageHeader, SectionCard, useAction} from '../ui';
import {QrImage} from '../QrImage';
import {ReceiptList} from './ReceiptList';

type Inst = {
  id: string;
  label: string;
  dueDate: string;
  amount: number;
  paid: number;
  lateFee: number;
  outstanding: number;
  status: string;
  reminders: string;
}

const INSTITUTE_LANGUAGE = 'institute';

const INST_BADGE: Record<string, {label: string; variant: 'success' | 'neutral' | 'warning' | 'error' | 'info'}> = {
  paid: {label: 'Paid', variant: 'success'},
  upcoming: {label: 'Upcoming', variant: 'neutral'},
  due: {label: 'Due today', variant: 'info'},
  overdue: {label: 'Overdue (grace)', variant: 'warning'},
  defaulting: {label: 'Defaulting', variant: 'error'},
};

function PaymentForm({student: s, due, today}: {student: {id: string; name: string}; due: number; today: string}) {
  const [amount, setAmount] = useState(due / 100);
  const [mode, setMode] = useState('upi');
  const [ref, setRef] = useState('');
  const [paidOn, setPaidOn] = useState(today);
  const requestKey = useRef<string | null>(null);
  const {run, busy, error} = useAction();
  const text = formatINR(Math.round(amount * 100));

  async function save() {
    if (!window.confirm(`Record ${text} by ${mode === 'cash' ? 'cash' : mode === 'upi' ? 'UPI' : 'card'} for ${s.name}, paid on ${formatDate(paidOn)}?`)) return;
    // A second try after a lost connection sends the same key, so the server never makes two receipts of it.
    requestKey.current ??= crypto.randomUUID();
    const r = await run('payment', {studentId: s.id, amount, mode, reference: mode === 'upi' ? ref : undefined, paidOn, requestKey: requestKey.current}, x => `Receipt ${x.receiptNo} for ${formatINR(x.amount as number)} created`);
    if (!r) return;
    requestKey.current = null;
    setAmount(0);
    setRef('');
  }

  return (
    <VStack gap={3}>
      <HStack gap={3} wrap="wrap" vAlign="end">
        <NumberInput label="Amount" units="₹" value={amount} onChange={v => setAmount(v ?? 0)} min={0} step={100} />
        <SegmentedControl label="Mode" value={mode} onChange={setMode}>
          <SegmentedControlItem value="upi" label="UPI" />
          <SegmentedControlItem value="cash" label="Cash" />
          <SegmentedControlItem value="card" label="Card" />
        </SegmentedControl>
        {mode === 'upi' && <TextInput label="UPI reference (UTR)" value={ref} onChange={setRef} placeholder="From the bank app" />}
        <DateInput label="Paid on" min={iso(addDays(today, -PAYMENT_BACK_DAYS))} max={iso(today)} value={iso(paidOn)} onChange={v => setPaidOn(v ?? today)} />
        <Button label={`Record ${text}`} variant="primary" isLoading={busy} isDisabled={amount <= 0} onClick={save} />
      </HStack>
      <Text type="supporting" color="secondary">Check the credit in your bank or UPI app first. The amount is applied to the oldest dues.</Text>
      {error && <Banner status="error" title={error} />}
    </VStack>
  );
}

function EraseStudent({student: s, receipts}: {student: {id: string; name: string}; receipts: number}) {
  const router = useRouter();
  const toast = useToast();
  const kept = `${receipts} fee receipt${receipts === 1 ? '' : 's'}`;
  async function erase() {
    const warning = receipts
      ? `Erase ${s.name}? Attendance, marks, batches, unpaid dues and the parent link are deleted. ${kept} will be kept. This cannot be undone.`
      : `Delete all records for ${s.name}? This cannot be undone.`;
    if (!window.confirm(warning)) return;
    try {
      const r = await post<{receiptsKept: number}>('/api/staff/delete-student', {studentId: s.id});
      toast({body: r.receiptsKept ? `Student erased. Fee receipts kept: ${r.receiptsKept}.` : 'Student deleted.'});
      router.push('/app/students');
    } catch (e) {
      toast({body: (e as Error).message, type: 'error'});
    }
  }
  return (
    <SectionCard title="Erase this student">
      <VStack gap={3}>
        <Text type="supporting" color="secondary">
          {receipts
            ? `Use when a guardian withdraws consent or asks for erasure. Deletes attendance, marks, batches, unpaid dues and the parent link, and hides the student from staff lists. ${kept} will be kept as payment records, with the student's and guardian's names.`
            : 'Use when a guardian withdraws consent or asks for erasure. Deletes the student, attendance, marks and fees. There are no receipts.'}
        </Text>
        <HStack>
          <Button label={receipts ? 'Erase student, keep receipts' : 'Delete student record'} variant="destructive" clickAction={erase} />
        </HStack>
      </VStack>
    </SectionCard>
  );
}

export function StudentDetail(props: {
  role: string;
  student: {id: string; name: string; grade: string; status: string; isMinor: boolean; cardToken: string; section: string | null; admissionNo: string | null; joinedOn: string | null};
  guardian: {name: string; phone: string; relation: string; language: Language | null};
  batches: string[];
  consent: Record<ConsentPurpose, boolean>;
  history: {id: string; purpose: ConsentPurpose; granted: boolean; channel: string; notice: string; at: number}[];
  instalments: Inst[];
  payments: PaymentRow[];
  today: string;
  attendance: {id: string; date: string; status: 'present' | 'absent'; source: string}[];
  parentUrl: string;
  cardQr: string;
}) {
  const {student: s, guardian: g, consent} = props;
  const {run, error} = useAction();
  const due = props.instalments.filter(i => i.status !== 'upcoming').reduce((t, i) => t + i.outstanding, 0);
  const instCols: TableColumn<Inst>[] = [
    {key: 'label', header: '#', width: proportional(1)},
    {key: 'dueDate', header: 'Due', width: proportional(2), renderCell: r => formatDate(r.dueDate)},
    {key: 'amount', header: 'Amount', width: proportional(2), align: 'end', renderCell: r => formatINR(r.amount + r.lateFee) + (r.lateFee ? ' (incl. late fee)' : '')},
    {key: 'outstanding', header: 'Balance', width: proportional(2), align: 'end', renderCell: r => formatINR(r.outstanding)},
    {key: 'status', header: 'Status', width: proportional(2), renderCell: r => <Badge label={INST_BADGE[r.status].label} variant={INST_BADGE[r.status].variant} />},
    {key: 'reminders', header: 'Reminders prepared', width: proportional(2), renderCell: r => <Text type="supporting" color="secondary">{r.reminders || '–'}</Text>},
  ];
  const histCols: TableColumn<(typeof props.history)[number]>[] = [
    {key: 'at', header: 'When', width: proportional(2), renderCell: r => formatInstant(r.at)},
    {key: 'purpose', header: 'Purpose', width: proportional(4), renderCell: r => <Text type="supporting">{PURPOSE_LABEL[r.purpose]}</Text>},
    {key: 'granted', header: 'Choice', width: proportional(1), renderCell: r => <Badge label={r.granted ? 'Yes' : 'No'} variant={r.granted ? 'success' : 'neutral'} />},
    {key: 'channel', header: 'Channel · notice', width: proportional(2), renderCell: r => <Text type="supporting" color="secondary">{r.channel.replace('_', ' ')} · {r.notice}</Text>},
  ];
  const pct = attendancePercent(props.attendance);

  return (
    <VStack gap={6}>
      <PageHeader
        title={s.name}
        description={[s.grade, s.section && `Section ${s.section}`, props.batches.join(', '), s.admissionNo && `Admission no. ${s.admissionNo}`, s.joinedOn && `Joined ${formatDate(s.joinedOn)}`].filter(Boolean).join(' · ')}
        actions={
          <>
            <Button label="Parent page" href={props.parentUrl} target="_blank" />
            {s.status === 'pending_consent' && <ActionButton label="Prepare consent link again" action="resend-consent" body={{studentId: s.id}} done={() => 'A new consent link is on the send list'} />}
            {due > 0 && consent.service_updates && <ActionButton label="Prepare fee reminder" action="remind" body={{studentId: s.id}} done={r => (r.prepared ? 'Reminder is on the send list' : "Today's reminder for this family is already on the send list, sent or skipped")} />}
          </>
        }
      />
      {s.status === 'pending_consent' && <Banner status="warning" title="Waiting for guardian consent" description="Send the consent link from the send list. Until they agree, the student cannot check in and nothing else is sent on WhatsApp." endContent={<Button label="Open send list" size="sm" href="/app/messages" />} />}

      <Grid columns={{minWidth: 300, max: 3, repeat: 'fit'}} gap={4}>
        <SectionCard title="Guardian and consent">
          <MetadataList>
            <MetadataListItem label="Guardian">{`${g.name} (${g.relation})`}</MetadataListItem>
            <MetadataListItem label="WhatsApp">{formatPhone(g.phone)}</MetadataListItem>
            <MetadataListItem label="Minor">{s.isMinor ? 'Yes (guardian consents)' : 'No'}</MetadataListItem>
            <MetadataListItem label="Class record">{consent.child_data ? 'Agreed' : 'Not yet'}</MetadataListItem>
            <MetadataListItem label="Updates">{consent.service_updates ? 'Opted in' : 'Not opted in'}</MetadataListItem>
            <MetadataListItem label="Offers">{consent.marketing ? 'Opted in' : 'Not opted in'}</MetadataListItem>
          </MetadataList>
          <Selector
            label="Messages in"
            options={[{value: INSTITUTE_LANGUAGE, label: 'Language of the institute'}, ...LANGUAGES.map(l => ({value: l as string, label: LANGUAGE_LABEL[l]}))]}
            value={g.language ?? INSTITUTE_LANGUAGE}
            onChange={v => run('guardian-language', {studentId: s.id, language: v === INSTITUTE_LANGUAGE ? '' : v}, () => 'Saved. New messages use this language.')}
            width="100%"
          />
          {error && <Banner status="error" title={error} />}
        </SectionCard>
        <SectionCard title="Attendance (last 30 marks)">
          <VStack gap={2}>
            <Text type="large" weight="semibold">{pct === null ? 'No marks yet' : `${pct}% present`}</Text>
            <Text type="supporting" color="secondary">{props.attendance.filter(a => a.status === 'absent').length} absences: {props.attendance.filter(a => a.status === 'absent').slice(0, 6).map(a => formatDate(a.date)).join(', ') || 'none'}</Text>
          </VStack>
        </SectionCard>
        <SectionCard title="ID card QR">
          <HStack gap={4} vAlign="center">
            <VStack width="40%">
              <QrImage src={props.cardQr} alt={`ID card QR for ${s.name}`} />
            </VStack>
            <VStack gap={1}>
              <Text type="label">Card code</Text>
              <Text type="code">{s.cardToken}</Text>
              <Text type="supporting" color="secondary">Print on the ID card. Staff scan it at the kiosk, or the student types it on the entrance QR page.</Text>
            </VStack>
          </HStack>
        </SectionCard>
      </Grid>

      <SectionCard title={`Fees · ${formatINR(due)} due now`}>
        <VStack gap={4}>
          <Table data={props.instalments} columns={instCols} idKey="id" density="compact" />
          {props.instalments.some(i => i.outstanding > 0) && <PaymentForm key={due} student={s} due={due} today={props.today} />}
        </VStack>
      </SectionCard>

      <SectionCard title="Receipts">
        <ReceiptList rows={props.payments} isOwner={props.role === 'owner'} hasStudent={false} />
      </SectionCard>

      <SectionCard title="Consent ledger">
        <Table data={props.history} columns={histCols} idKey="id" density="compact" emptyState={<Text color="secondary">No consent recorded yet.</Text>} />
      </SectionCard>

      {props.role === 'owner' && <EraseStudent student={s} receipts={props.payments.length} />}
    </VStack>
  );
}
