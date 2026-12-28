'use client';

import {useState} from 'react';
import {VStack, HStack} from '@astryxdesign/core/Layout';
import {Grid} from '@astryxdesign/core/Grid';
import {Text} from '@astryxdesign/core/Text';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {List, ListItem} from '@astryxdesign/core/List';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {Selector} from '@astryxdesign/core/Selector';
import {TextInput} from '@astryxdesign/core/TextInput';
import {cashDifference, formatDate, formatINR, formatInstant, MIN_REASON} from '@/domain';
import type {dayCloseList, DaySheet} from '@/server/store/day-close';
import {SectionCard, StatTile, useAction} from '../ui';

type Past = Awaited<ReturnType<typeof dayCloseList>>['closes'][number];

const days = (from: string, to: string) => (from === to ? formatDate(to) : `${formatDate(from)} to ${formatDate(to)}`);

function Behind({sheet}: {sheet: DaySheet}) {
  return (
    <>
      <SectionCard title={`Receipts of ${days(sheet.from, sheet.date)}`}>
        {sheet.receipts.length === 0 ? (
          <Text color="secondary">No payment was recorded for this time.</Text>
        ) : (
          <List hasDividers density="compact">
            {sheet.receipts.map(r => (
              <ListItem
                key={r.id}
                align="start"
                label={r.student}
                description={
                  <VStack gap={0.5}>
                    <Text type="supporting" color="secondary">{[r.receiptNo, sheet.from !== sheet.date && formatDate(r.paidOn), r.recordedBy && `recorded by ${r.recordedBy}`].filter(Boolean).join(' · ')}</Text>
                    {r.isVoid && <Text type="supporting">{r.counts ? 'Cancelled, and the money was given back' : 'Cancelled, not counted'}</Text>}
                  </VStack>
                }
                endContent={<Text weight="semibold" hasStrikethrough={!r.counts}>{`${formatINR(r.amount)} ${r.mode.toUpperCase()}`}</Text>}
              />
            ))}
          </List>
        )}
      </SectionCard>
      {sheet.refunds.length > 0 && (
        <SectionCard title="Money given back">
          <List hasDividers density="compact">
            {sheet.refunds.map(r => (
              <ListItem key={r.id} align="start" label={r.student} description={<Text type="supporting" color="secondary">{`${r.receiptNo}: ${r.reason}`}</Text>} endContent={<Text weight="semibold">{`${formatINR(-r.amount)} ${r.mode.toUpperCase()}`}</Text>} />
            ))}
          </List>
        </SectionCard>
      )}
      {sheet.cancelled.length > 0 && (
        <SectionCard title="Receipts cancelled since the last count">
          <List hasDividers density="compact">
            {sheet.cancelled.map(r => (
              <ListItem
                key={r.id}
                align="start"
                label={r.student}
                description={<Text type="supporting" color="secondary">{`${r.receiptNo} of ${formatDate(r.paidOn)}, by ${r.voidedBy ?? 'the owner'}: ${r.reason}`}</Text>}
                endContent={<Text weight="semibold">{`${formatINR(r.amount)} ${r.mode.toUpperCase()}`}</Text>}
              />
            ))}
          </List>
        </SectionCard>
      )}
    </>
  );
}

function Count({sheet, openDays, onDay}: {sheet: DaySheet; openDays: string[]; onDay: (date: string) => Promise<void>}) {
  const [counted, setCounted] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const {run, busy, error} = useAction();
  const paise = counted === null ? null : Math.round(counted * 100);
  const difference = paise === null ? null : cashDifference(sheet.cash, paise);
  const needsNote = difference !== null && difference.amount !== 0;

  async function close() {
    if (paise === null || difference === null) return;
    const question = `Close ${formatDate(sheet.date)}? Expected cash ${formatINR(sheet.cash)}, counted ${formatINR(paise)}. ${difference.text}. After this, no payment can be dated ${formatDate(sheet.date)} or earlier, and the count cannot be changed.`;
    if (!window.confirm(question)) return;
    const r = await run('close-day', {date: sheet.date, counted, stamp: sheet.stamp, note: note || undefined}, () => `${formatDate(sheet.date)} is closed`);
    if (!r) await onDay(sheet.date); // Somebody recorded a payment meanwhile: show the current amounts.
  }

  return (
    <SectionCard title="Count the cash">
      <VStack gap={4}>
        <Selector label="Close up to the end of" options={openDays.map(d => ({value: d, label: formatDate(d)}))} value={sheet.date} onChange={d => void onDay(d)} width="100%" />
        {sheet.from !== sheet.date && <Text color="secondary">{`This count covers ${days(sheet.from, sheet.date)}, everything since the last one.`}</Text>}
        <Grid columns={{minWidth: 140, max: 3, repeat: 'fit'}} gap={3}>
          <StatTile label="Expected cash" value={formatINR(sheet.cash)} />
          <StatTile label="UPI" value={formatINR(sheet.upi)} sub="Compare with your bank app" />
          <StatTile label="Card" value={formatINR(sheet.card)} />
        </Grid>
        <NumberInput label="Cash you counted" description="Only fee money. Leave out the change you keep in the box." units="₹" value={counted} onChange={v => setCounted(v)} min={0} width="100%" />
        {difference && <Banner status={needsNote ? 'warning' : 'success'} title={difference.text} description={needsNote ? 'Write what happened. You can still close the day.' : undefined} />}
        {needsNote && <TextInput label="Note" value={note} onChange={setNote} placeholder="For example: ₹500 given for chalk" width="100%" />}
        {error && <Banner status="error" title={error} />}
        <HStack>
          <Button label={`Close ${formatDate(sheet.date)}`} variant="primary" isLoading={busy} isDisabled={difference === null || (needsNote && note.trim().length < MIN_REASON)} onClick={close} />
        </HStack>
      </VStack>
    </SectionCard>
  );
}

/** Cash count at the end of the day. `sheet` is null when today is already closed. */
export function DayClose({sheet, openDays, closes}: {sheet: DaySheet | null; openDays: string[]; closes: Past[]}) {
  const [picked, setPicked] = useState<DaySheet | null>(null);
  const {run, error} = useAction();
  const shown = picked && openDays.includes(picked.date) ? picked : sheet;

  async function load(date: string) {
    const r = await run('day-sheet', {date});
    if (r) setPicked(r as unknown as DaySheet);
  }

  return (
    <VStack gap={4}>
      {error && <Banner status="error" title={error} />}
      {shown ? (
        <>
          <Count key={shown.date} sheet={shown} openDays={openDays} onDay={load} />
          <Behind sheet={shown} />
        </>
      ) : (
        <Banner status="success" title="Today is closed" description="New payments can be recorded from tomorrow. A receipt that is cancelled now shows up on the next count." />
      )}
      {closes.length > 0 && (
        <SectionCard title="Earlier counts">
          <List hasDividers density="compact">
            {closes.map(c => (
              <ListItem
                key={c.id}
                align="start"
                label={days(c.from, c.date)}
                description={
                  <VStack gap={0.5}>
                    <Text type="supporting">{`${cashDifference(c.expected, c.counted).text}. Expected ${formatINR(c.expected)}, UPI ${formatINR(c.upi)}, card ${formatINR(c.card)}`}</Text>
                    {c.note && <Text type="supporting">{c.note}</Text>}
                    <Text type="supporting" color="secondary">{`Closed by ${c.by ?? 'a former colleague'}, ${formatInstant(c.at)}`}</Text>
                  </VStack>
                }
                endContent={<Text weight="semibold">{formatINR(c.counted)}</Text>}
              />
            ))}
          </List>
        </SectionCard>
      )}
    </VStack>
  );
}
