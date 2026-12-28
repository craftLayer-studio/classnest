'use client';

import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {TextInput} from '@astryxdesign/core/TextInput';
import {formatDate, formatINR, istDateKey} from '@/domain';
import type {parentPage} from '@/server/store/parent';
import {post} from '@/lib/api';

export type ParentClaim = NonNullable<Awaited<ReturnType<typeof parentPage>>>['claims'][number];

/** What the parent told the institute, and what came of it. */
export function ClaimNotes({claims}: {claims: ParentClaim[]}) {
  return claims.map(c =>
    c.status === 'pending' ? (
      <Banner key={c.id} status="info" title={`${formatINR(c.amount)} is being checked`} description={`You told the institute on ${formatDate(istDateKey(c.at))}, UPI reference ${c.reference}. Please do not pay it again. The fees change after the institute has found the money.`} />
    ) : (
      <Banner key={c.id} status="warning" title={`${formatINR(c.amount)} was not confirmed`} description={`UPI reference ${c.reference}. The institute wrote: ${c.reason ?? 'no reason'}`} />
    ),
  );
}

/** "I have paid": tells the institute where to look. It is not a receipt and changes no fees. */
export function PaidClaim({token, amount: due}: {token: string; amount: number}) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [amount, setAmount] = useState(due / 100);
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await post('/api/public/claim', {token, amount, reference});
      setIsOpen(false);
      setReference('');
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!isOpen) return <Button label="I have paid" size="lg" width="100%" onClick={() => setIsOpen(true)} />;
  return (
    <VStack gap={3}>
      <Text type="supporting" color="secondary">The institute looks for your payment in its bank account. When they find it, the receipt shows on this page.</Text>
      <NumberInput label="Amount you paid" units="₹" value={amount} onChange={v => setAmount(v ?? 0)} min={0} width="100%" />
      <TextInput label="UPI reference (UTR)" description="Open the payment in your UPI app. It is the number called UTR or UPI transaction ID." value={reference} onChange={setReference} width="100%" />
      {error && <Banner status="error" title={error} />}
      <Button label={`Tell the institute I paid ${formatINR(Math.round(amount * 100))}`} variant="primary" size="lg" width="100%" isLoading={busy} isDisabled={amount <= 0 || !reference.trim()} onClick={send} />
      <Button label="Close" variant="ghost" width="100%" onClick={() => setIsOpen(false)} />
    </VStack>
  );
}
