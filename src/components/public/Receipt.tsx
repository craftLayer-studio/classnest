'use client';

import {VStack} from '@astryxdesign/core/Layout';
import {Banner} from '@astryxdesign/core/Banner';
import {Card} from '@astryxdesign/core/Card';
import {Heading, Text} from '@astryxdesign/core/Text';
import {Button} from '@astryxdesign/core/Button';
import {MetadataList, MetadataListItem} from '@astryxdesign/core/MetadataList';
import {formatDate, formatINR, formatInstant, GST_RATE_PERCENT, istDateKey} from '@/domain';
import {PublicShell} from './PublicShell';

type Issuer = {name: string; address: string | null; city: string; gstin: string | null; isDemo: boolean};
type Saved = {no: string; paidOn: string; at: number; amount: number; mode: string; reference: string | null; taxLine: string | null};
type Cancelled = {at: number; refunded: number | null; refundedOn: string | null};

export function Receipt({issuer, receipt, cancelled, student, grade, guardian, split}: {issuer: Issuer; receipt: Saved; cancelled: Cancelled | null; student: string; grade: string; guardian: string; split: {taxable: number; cgst: number; sgst: number} | null}) {
  const refund = cancelled?.refunded && cancelled.refundedOn ? ` ${formatINR(cancelled.refunded)} was given back on ${formatDate(cancelled.refundedOn)}.` : '';
  return (
    <PublicShell org={issuer.name} isDemo={issuer.isDemo}>
      <VStack gap={4}>
        <Heading level={1}>{cancelled ? 'Fee receipt, cancelled' : 'Fee receipt'}</Heading>
        {cancelled && <Banner status="error" title={`Cancelled on ${formatDate(istDateKey(cancelled.at))}`} description={`This receipt is not valid and does not count as a payment.${refund} Questions? Ask the institute.`} />}
        <Card>
          <MetadataList>
            <MetadataListItem label="Receipt no.">{receipt.no}</MetadataListItem>
            <MetadataListItem label="Paid on">{formatDate(receipt.paidOn)}</MetadataListItem>
            {istDateKey(receipt.at) !== receipt.paidOn && <MetadataListItem label="Recorded">{formatInstant(receipt.at)}</MetadataListItem>}
            <MetadataListItem label="Received from">{guardian}</MetadataListItem>
            <MetadataListItem label="For">{`${student} (${grade})`}</MetadataListItem>
            <MetadataListItem label="Mode">{`${receipt.mode.toUpperCase()}${receipt.reference ? ` · ${receipt.reference}` : ''}`}</MetadataListItem>
            {split && <MetadataListItem label="Taxable value">{formatINR(split.taxable)}</MetadataListItem>}
            {split && <MetadataListItem label={`CGST ${GST_RATE_PERCENT / 2}%`}>{formatINR(split.cgst)}</MetadataListItem>}
            {split && <MetadataListItem label={`SGST ${GST_RATE_PERCENT / 2}%`}>{formatINR(split.sgst)}</MetadataListItem>}
            <MetadataListItem label={cancelled ? 'Total, cancelled' : 'Total received'}>
              <Text weight="semibold" hasStrikethrough={cancelled !== null}>{formatINR(receipt.amount)}</Text>
            </MetadataListItem>
            {issuer.gstin && <MetadataListItem label="GSTIN">{issuer.gstin}</MetadataListItem>}
          </MetadataList>
        </Card>
        {receipt.taxLine && <Text type="supporting">{receipt.taxLine}</Text>}
        <Text type="supporting" color="secondary">{issuer.name}, {issuer.address ?? issuer.city}. Computer-generated receipt; no signature needed.{issuer.isDemo ? ' Demo receipt: not a real payment.' : ''}</Text>
        <Button label="Print or save as PDF" onClick={() => window.print()} />
      </VStack>
    </PublicShell>
  );
}
