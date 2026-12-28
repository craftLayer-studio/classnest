'use client';

import {useEffect, useState, type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {VStack, HStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Link} from '@astryxdesign/core/Link';
import {Tab, TabList} from '@astryxdesign/core/TabList';
import {useToast} from '@astryxdesign/core/Toast';
import {formatInstant, formatPhone, TEMPLATE_LABEL} from '@/domain';
import {post} from '@/lib/api';
import type {MessageMark, SendItem, sendList} from '@/server/store/messages';
import {PageHeader} from '../ui';

type Data = Awaited<ReturnType<typeof sendList>>;
type TabName = 'toSend' | 'done' | 'skipped';

/** The text line by line, as the parent gets it. Links are clickable, so the consent and parent pages can be tried out. */
function Body({text}: {text: string}) {
  return (
    <VStack gap={0.5}>
      {text.split('\n').map((line, n) => (
        <Text key={n} type="supporting" wordBreak="break-word">
          {line.split(/(https?:\/\/\S+|\/(?:consent|p|receipt)\/[\w-]+)/g).map((p, i) => (/^(https?:\/\/|\/)/.test(p) ? <Link key={i} href={p} target="_blank">{p}</Link> : p))}
        </Text>
      ))}
    </VStack>
  );
}

/** Who did what, in words that claim no more than a person told us. */
function lastStep(m: SendItem): string | null {
  const by = m.handledAt === null ? '' : ` by ${m.handledBy ?? 'a former colleague'}, ${formatInstant(m.handledAt)}`;
  switch (m.state) {
    case 'to_send':
      return by && `Put back on the list${by}`;
    case 'opened':
      return `WhatsApp opened${by}`;
    case 'sent_by_hand':
      return `Marked sent${by}`;
    case 'called':
      return `Marked as called${by}`;
    case 'skipped':
      return `Skipped${by}`;
    case 'simulated':
      return `Simulated, not sent${by && `. Marked${by}`}`;
    case 'expired':
      return m.askLate ? `WhatsApp opened${by}. Nobody said if it was sent.` : 'Too old or no longer needed. It was not sent.';
    default:
      return m.state === 'sent' ? 'Sent' : 'Failed';
  }
}

function Message({m, isDemo}: {m: SendItem; isDemo: boolean}) {
  const router = useRouter();
  const toast = useToast();
  const [asking, setAsking] = useState(false);

  async function act(action: string, body: Record<string, string> = {}) {
    try {
      await post(`/api/staff/${action}`, {messageId: m.id, ...body});
    } catch (e) {
      toast({body: (e as Error).message, type: 'error'});
    }
    router.refresh();
  }
  const mark = (as: MessageMark) => async () => {
    await act('message-mark', {mark: as});
    setAsking(false);
  };
  // The link itself opens WhatsApp. Browsers block a window that opens after a request.
  const open = (label: string, variant: 'primary' | 'ghost') =>
    isDemo ? (
      <Button label={label} variant={variant} onClick={() => setAsking(true)} />
    ) : (
      <Button
        label={label}
        variant={variant}
        href={m.link ?? undefined}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => {
          setAsking(true);
          void act('message-open');
        }}
      />
    );
  const skip = <Button label="Skip" variant="ghost" clickAction={mark('skipped')} />;

  let actions: ReactNode = null;
  if (m.askLate) {
    actions = (
      <>
        <Button label="It was sent" clickAction={mark('sent')} />
        <Button label="It was not sent" variant="ghost" clickAction={mark('skipped')} />
      </>
    );
  } else if (m.canPutBack) {
    actions = <Button label="Put back on the list" variant="ghost" size="sm" clickAction={mark('back')} />;
  } else if (m.state === 'to_send' || m.state === 'opened') {
    if (m.contact === 'call') {
      actions = (
        <>
          <Button label={`Call ${formatPhone(m.phone)}`} variant="primary" href={`tel:${m.phone}`} />
          <Button label="I called" clickAction={mark('called')} />
          {skip}
        </>
      );
    } else if (m.contact === 'none') {
      actions = <Button label="Take off the list" clickAction={mark('skipped')} />;
    } else if (asking || m.state === 'opened') {
      actions = (
        <>
          <Button label="Yes, sent" variant="primary" clickAction={mark('sent')} />
          <Button label="Later" clickAction={isDemo ? () => setAsking(false) : mark('later')} />
          {skip}
          {open('Open again', 'ghost')}
        </>
      );
    } else {
      actions = (
        <>
          {open('Open WhatsApp', 'primary')}
          {skip}
        </>
      );
    }
  }

  const waits = m.state === 'to_send' || m.state === 'opened';
  const step = lastStep(m);
  return (
    <Card>
      <VStack gap={3}>
        <HStack gap={2} hAlign="between" vAlign="start">
          <VStack gap={0.5}>
            <Text weight="semibold">{m.guardian ?? formatPhone(m.phone)}</Text>
            <Text type="supporting" color="secondary">{[m.student && `for ${m.student}`, m.guardian && formatPhone(m.phone), formatInstant(m.createdAt)].filter(Boolean).join(' · ')}</Text>
          </VStack>
          <Badge label={TEMPLATE_LABEL[m.template] ?? m.template} variant={m.template === 'absence_alert' ? 'warning' : 'neutral'} />
        </HStack>
        <Body text={m.body} />
        {step && <Text type="supporting" color="secondary">{step}</Text>}
        {waits && m.contact === 'call' && <Text type="supporting">No WhatsApp consent. Please call this parent.</Text>}
        {waits && m.contact === 'none' && <Text type="supporting">This parent does not want offers. Do not send it.</Text>}
        {waits && m.contact === 'whatsapp' && (asking || m.state === 'opened') && <Text weight="semibold">Did you press send in WhatsApp?</Text>}
        {actions && (
          <HStack gap={2} wrap="wrap">
            {actions}
          </HStack>
        )}
      </VStack>
    </Card>
  );
}

const EMPTY: Record<TabName, {title: string; description: string}> = {
  toSend: {title: 'Nothing to send', description: 'Messages appear here when you close a register, record a payment, publish results or prepare fee reminders.'},
  done: {title: 'Nothing done yet', description: 'Open a message under To send, press send in WhatsApp, then come back and tap Yes.'},
  skipped: {title: 'Nothing skipped', description: 'Messages you skip and messages that got too old appear here.'},
};

export function SendList({data}: {data: Data}) {
  const router = useRouter();
  const [tab, setTab] = useState<TabName>('toSend');
  const rows = data[tab];

  // Back from WhatsApp: show what a colleague has done in the meantime.
  useEffect(() => {
    const refresh = () => document.visibilityState === 'visible' && router.refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [router]);

  return (
    <VStack gap={4}>
      <PageHeader title="Send list" description="ClassNest writes the messages. You send them from your own WhatsApp, one by one, and say when it is done." />
      {data.isDemo && <Banner status="info" title="Demo: WhatsApp is not opened, because the numbers are made up" description="You can try every step. Nothing leaves this app, and a message you confirm is saved as simulated." />}
      <TabList value={tab} onChange={v => setTab(v as TabName)} layout="fill" hasDivider>
        <Tab value="toSend" label={`To send (${data.total})`} />
        <Tab value="done" label="Done" />
        <Tab value="skipped" label="Skipped" />
      </TabList>
      {tab === 'toSend' && data.waitForMorning && <Banner status="warning" title="Better to send in the morning" description="It is between 8 pm and 8 am. Absence messages can go now." />}
      {rows.length === 0 && <EmptyState title={EMPTY[tab].title} description={EMPTY[tab].description} headingLevel={2} isCompact />}
      {rows.map(m => (
        <Message key={m.id} m={m} isDemo={data.isDemo} />
      ))}
      {tab === 'toSend' && data.total > rows.length && <Text color="secondary">{`${data.total - rows.length} more. They move up as you work through the list.`}</Text>}
    </VStack>
  );
}
