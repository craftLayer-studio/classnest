'use client';

import {useState} from 'react';
import {VStack, HStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {DateInput} from '@astryxdesign/core/DateInput';
import {Dialog} from '@astryxdesign/core/Dialog';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Link} from '@astryxdesign/core/Link';
import {List, ListItem} from '@astryxdesign/core/List';
import {TextInput} from '@astryxdesign/core/TextInput';
import {addDays, formatINR, formatInstant, istDateKey, MIN_REASON, PAYMENT_BACK_DAYS} from '@/domain';
import type {ClaimRow} from '@/server/store/claims';
import {iso} from '@/lib/dates';
import {SectionCard, useAction} from '../ui';

function Accept({c, today}: {c: ClaimRow; today: string}) {
  const oldest = addDays(today, -PAYMENT_BACK_DAYS);
  const told = istDateKey(c.at);
  const [isOpen, setIsOpen] = useState(false);
  const [paidOn, setPaidOn] = useState(told < oldest ? today : told);
  const {run, busy, error} = useAction();
  const amount = formatINR(c.amount);
  return (
    <>
      <Button label="It arrived" size="sm" variant="primary" onClick={() => setIsOpen(true)} />
      <Dialog isOpen={isOpen} onOpenChange={setIsOpen} width="30rem" padding={6} purpose="form">
        <VStack gap={4}>
          <Heading level={2}>{`Make a receipt for ${amount}?`}</Heading>
          <Text>{`${c.student}, UPI reference ${c.reference}. Do this only after you have seen ${amount} in your bank or UPI app.`}</Text>
          <DateInput label="Paid on" min={iso(oldest)} max={iso(today)} value={iso(paidOn)} onChange={v => setPaidOn(v ?? today)} width="100%" />
          {error && <Banner status="error" title={error} />}
          <HStack gap={2} wrap="wrap">
            <Button label={`Make receipt for ${amount}`} variant="primary" isLoading={busy} onClick={() => run('accept-claim', {claimId: c.id, paidOn}, r => `Receipt ${r.receiptNo} created. The message for the parent is on the send list.`)} />
            <Button label="Not yet" variant="ghost" onClick={() => setIsOpen(false)} />
          </HStack>
        </VStack>
      </Dialog>
    </>
  );
}

function Reject({c}: {c: ClaimRow}) {
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState('');
  const {run, busy, error} = useAction();
  return (
    <>
      <Button label="Not found" size="sm" onClick={() => setIsOpen(true)} />
      <Dialog isOpen={isOpen} onOpenChange={setIsOpen} width="30rem" padding={6} purpose="form">
        <VStack gap={4}>
          <Heading level={2}>{`Reject ${formatINR(c.amount)}?`}</Heading>
          <Text>{`The dues of ${c.student} stay as they are. The parent sees your reason on the parent page and can try again.`}</Text>
          <TextInput label="Reason for the parent" value={reason} onChange={setReason} placeholder="For example: no payment with this reference in our bank" width="100%" />
          {error && <Banner status="error" title={error} />}
          <HStack gap={2} wrap="wrap">
            <Button label="Reject" variant="destructive" isLoading={busy} isDisabled={reason.trim().length < MIN_REASON} onClick={() => run('reject-claim', {claimId: c.id, reason}, () => 'Rejected. The reason is on the parent page.')} />
            <Button label="Back" variant="ghost" onClick={() => setIsOpen(false)} />
          </HStack>
        </VStack>
      </Dialog>
    </>
  );
}

/** Parents who tapped "I have paid". Nothing changes until somebody has looked in the bank app. */
export function Claims({pending, handled, today}: {pending: ClaimRow[]; handled: ClaimRow[]; today: string}) {
  return (
    <VStack gap={4}>
      <SectionCard title="Parents who say they have paid">
        {pending.length === 0 ? (
          <EmptyState title="Nothing to check" description='When a parent taps "I have paid" on the parent page, the amount and the UPI reference appear here.' isCompact />
        ) : (
          <VStack gap={3}>
            <Text color="secondary">Look for the reference in your bank or UPI app first. The dues do not change until you make the receipt.</Text>
            <List hasDividers density="compact">
              {pending.map(c => (
                <ListItem
                  key={c.id}
                  align="start"
                  label={<Link href={`/app/students/${c.studentId}`}>{c.student}</Link>}
                  description={
                    <VStack gap={1}>
                      <Text type="supporting" wordBreak="break-word">{`UPI reference ${c.reference}`}</Text>
                      <Text type="supporting" color="secondary">{`${c.guardian}, ${formatInstant(c.at)}`}</Text>
                      <HStack gap={2} wrap="wrap">
                        <Accept c={c} today={today} />
                        <Reject c={c} />
                        <Button label="Call" size="sm" variant="ghost" href={`tel:${c.phone}`} />
                      </HStack>
                    </VStack>
                  }
                  endContent={<Text weight="semibold">{formatINR(c.amount)}</Text>}
                />
              ))}
            </List>
          </VStack>
        )}
      </SectionCard>
      {handled.length > 0 && (
        <SectionCard title="Checked lately">
          <List hasDividers density="compact">
            {handled.map(c => (
              <ListItem
                key={c.id}
                align="start"
                label={c.student}
                description={
                  <VStack gap={0.5}>
                    <Text type="supporting" color="secondary">{`${c.status === 'accepted' ? 'Receipt made' : 'Rejected'} by ${c.handledBy ?? 'a former colleague'}${c.handledAt ? `, ${formatInstant(c.handledAt)}` : ''}`}</Text>
                    {c.receiptToken && <Link href={`/receipt/${c.receiptToken}`} target="_blank">{c.receiptNo}</Link>}
                    {c.reason && <Text type="supporting">{c.reason}</Text>}
                  </VStack>
                }
                endContent={
                  <VStack gap={0.5} hAlign="end">
                    <Text weight="semibold">{formatINR(c.amount)}</Text>
                    <Badge label={c.status === 'accepted' ? 'Receipt made' : 'Rejected'} variant={c.status === 'accepted' ? 'success' : 'neutral'} />
                  </VStack>
                }
              />
            ))}
          </List>
        </SectionCard>
      )}
    </VStack>
  );
}
