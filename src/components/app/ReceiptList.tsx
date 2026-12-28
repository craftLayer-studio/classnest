'use client';

import {useState} from 'react';
import {VStack, HStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Dialog} from '@astryxdesign/core/Dialog';
import {Link} from '@astryxdesign/core/Link';
import {List, ListItem} from '@astryxdesign/core/List';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {TextInput} from '@astryxdesign/core/TextInput';
import {formatDate, formatINR, formatInstant, MIN_REASON} from '@/domain';
import type {PaymentRow} from '@/server/store/receipts';
import {useAction} from '../ui';

/** Owner only. The receipt stays, with its number and the word "Cancelled". */
function CancelReceipt({p}: {p: PaymentRow}) {
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState('');
  const {run, busy, error} = useAction();
  const amount = formatINR(p.amount);
  async function cancel() {
    const r = await run('void-payment', {paymentId: p.id, reason}, x => `Receipt ${p.receiptNo} is cancelled. ${amount} is due again.${x.fromNewest ? ' It went back on the newest paid instalments, because this older receipt did not save which ones it paid.' : ''}`);
    if (r) setIsOpen(false);
  }
  return (
    <>
      <Button label="Cancel receipt" size="sm" variant="ghost" onClick={() => setIsOpen(true)} />
      <Dialog isOpen={isOpen} onOpenChange={setIsOpen} width="30rem" padding={6} purpose="form">
        <VStack gap={4}>
          <Heading level={2}>{`Cancel receipt for ${amount}?`}</Heading>
          <Text>{`${p.receiptNo}, ${p.student}. The receipt keeps its number and then shows "Cancelled". ${amount} becomes due again. This cannot be undone: record the payment again if you cancel the wrong one.`}</Text>
          <TextInput label="Reason" description={`At least ${MIN_REASON} characters. Only your team sees it.`} value={reason} onChange={setReason} placeholder="For example: wrong student" width="100%" />
          {error && <Banner status="error" title={error} />}
          <HStack gap={2} wrap="wrap">
            <Button label={`Cancel ${amount}`} variant="destructive" isLoading={busy} isDisabled={reason.trim().length < MIN_REASON} onClick={cancel} />
            <Button label="Keep the receipt" variant="ghost" onClick={() => setIsOpen(false)} />
          </HStack>
        </VStack>
      </Dialog>
    </>
  );
}

function RecordRefund({p}: {p: PaymentRow}) {
  const [isOpen, setIsOpen] = useState(false);
  const [amount, setAmount] = useState(p.amount / 100);
  const [mode, setMode] = useState('cash');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState(p.cancelled?.reason ?? '');
  const {run, busy, error} = useAction();
  const text = formatINR(Math.round(amount * 100));
  async function save() {
    const r = await run('refund-payment', {paymentId: p.id, amount, mode, reference: mode === 'upi' ? reference : undefined, reason}, () => `Refund of ${text} is recorded`);
    if (r) setIsOpen(false);
  }
  return (
    <>
      <Button label="Record refund" size="sm" variant="ghost" onClick={() => setIsOpen(true)} />
      <Dialog isOpen={isOpen} onOpenChange={setIsOpen} width="30rem" padding={6} purpose="form">
        <VStack gap={4}>
          <Heading level={2}>Did you give money back?</Heading>
          <Text>{`Receipt ${p.receiptNo} for ${formatINR(p.amount)} is cancelled. Record a refund only if the money had arrived and you returned it. It counts for today's cash.`}</Text>
          <NumberInput label="Amount returned" units="₹" value={amount} onChange={v => setAmount(v ?? 0)} min={0} max={p.amount / 100} width="100%" />
          <SegmentedControl label="How" value={mode} onChange={setMode}>
            <SegmentedControlItem value="cash" label="Cash" />
            <SegmentedControlItem value="upi" label="UPI" />
            <SegmentedControlItem value="card" label="Card" />
          </SegmentedControl>
          {mode === 'upi' && <TextInput label="UPI reference (UTR)" value={reference} onChange={setReference} width="100%" />}
          <TextInput label="Reason" value={reason} onChange={setReason} width="100%" />
          {error && <Banner status="error" title={error} />}
          <HStack gap={2} wrap="wrap">
            <Button label={`Record refund of ${text}`} variant="primary" isLoading={busy} isDisabled={amount <= 0 || reason.trim().length < MIN_REASON} onClick={save} />
            <Button label="Close" variant="ghost" onClick={() => setIsOpen(false)} />
          </HStack>
        </VStack>
      </Dialog>
    </>
  );
}

/** Receipts with who took the money. Only the owner sees the buttons, and the server checks it again. */
export function ReceiptList({rows, isOwner, hasStudent}: {rows: PaymentRow[]; isOwner: boolean; hasStudent: boolean}) {
  if (rows.length === 0) return <Text color="secondary">No payments yet.</Text>;
  return (
    <List hasDividers density="compact">
      {rows.map(p => (
        <ListItem
          key={p.id}
          align="start"
          label={<Link href={`/receipt/${p.receiptToken}`} target="_blank">{p.receiptNo}</Link>}
          description={
            <VStack gap={1}>
              {hasStudent && <Text type="supporting">{p.student}</Text>}
              <Text type="supporting" color="secondary">{[formatDate(p.paidOn), p.mode.toUpperCase(), p.reference, p.recordedBy && `recorded by ${p.recordedBy}`].filter(Boolean).join(' · ')}</Text>
              {p.cancelled && <Text type="supporting">{`Cancelled by ${p.cancelled.by ?? 'the owner'}, ${formatInstant(p.cancelled.at)}: ${p.cancelled.reason}`}</Text>}
              {p.refund && <Text type="supporting">{`${formatINR(p.refund.amount)} given back (${p.refund.mode.toUpperCase()}) on ${formatDate(p.refund.paidOn)}`}</Text>}
              {isOwner && !p.cancelled && (
                <HStack>
                  <CancelReceipt p={p} />
                </HStack>
              )}
              {isOwner && p.cancelled && !p.refund && (
                <HStack>
                  <RecordRefund p={p} />
                </HStack>
              )}
            </VStack>
          }
          endContent={
            <VStack gap={0.5} hAlign="end">
              <Text weight="semibold" hasStrikethrough={p.cancelled !== null}>{formatINR(p.amount)}</Text>
              {p.cancelled && <Badge label="Cancelled" variant="neutral" />}
            </VStack>
          }
        />
      ))}
    </List>
  );
}
