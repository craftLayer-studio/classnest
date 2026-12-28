'use client';

import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {VStack, HStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Dialog} from '@astryxdesign/core/Dialog';
import {List, ListItem} from '@astryxdesign/core/List';
import {useToast} from '@astryxdesign/core/Toast';
import type {registerPreview} from '@/server/store/attendance';
import {post} from '@/lib/api';
import {useAction} from '../ui';

type Preview = Awaited<ReturnType<typeof registerPreview>>;

/**
 * "Close register" for one batch. The person first answers "Was the class held?" when most of the batch is
 * missing, then sees the names. Absences are written and parent messages prepared only after the last button.
 */
export function CloseRegister({batchId}: {batchId: string}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [held, setHeld] = useState(false);
  const {run, busy, error, setError} = useAction();
  const router = useRouter();
  const toast = useToast();

  async function load() {
    try {
      const next = await post<Preview>('/api/staff/register-preview', {batchId});
      setPreview(next.absent.length > 0 ? next : null);
      if (next.absent.length === 0) {
        toast({body: 'Nobody is left to confirm. This register is closed.'});
        router.refresh();
      }
    } catch (e) {
      setPreview(null);
      toast({body: (e as Error).message, type: 'error'});
      router.refresh();
    }
  }

  async function open() {
    setHeld(false);
    setError(null);
    await load();
  }

  async function confirm(p: Preview) {
    const done = await run('close-register', {batchId, confirmedAbsent: p.absent.map(s => s.id), classHeld: held}, r => {
      const call = r.withoutConsent ? ` ${r.withoutConsent} without WhatsApp consent: please call.` : '';
      return `Register closed. ${r.markedAbsent} marked absent, ${r.messagesPrepared} parent messages prepared (simulated, not sent).${call}`;
    });
    if (done) setPreview(null);
    else await load(); // Someone checked in or closed it meanwhile: show the current names.
  }

  const count = preview?.absent.length ?? 0;
  const students = `${count} student${count === 1 ? '' : 's'}`;

  return (
    <>
      <Button label="Close register" size="sm" variant="primary" clickAction={open} />
      <Dialog isOpen={preview !== null} onOpenChange={o => !o && setPreview(null)} width="30rem" padding={6}>
        {preview && preview.askIfHeld && !held && (
          <VStack gap={4}>
            <Heading level={2}>Was the class held?</Heading>
            <Text>{`${count} of ${preview.total} students in ${preview.batch} would be marked absent. If there was no class today, nobody should be.`}</Text>
            <HStack gap={2} wrap="wrap">
              <Button label="Yes, the class was held" variant="primary" onClick={() => setHeld(true)} />
              <Button
                label="No class today"
                onClick={() => {
                  setPreview(null);
                  toast({body: 'Nobody was marked absent. The register stays open.'});
                }}
              />
            </HStack>
          </VStack>
        )}
        {preview && (!preview.askIfHeld || held) && (
          <VStack gap={4}>
            <Heading level={2}>{`Mark ${students} absent?`}</Heading>
            <Text color="secondary">{`${preview.batch}, today. If a name is wrong, go back and tap Present for that student.`}</Text>
            <List hasDividers density="compact">
              {preview.absent.map(s => (
                <ListItem key={s.id} label={s.name} description={s.canMessage ? 'A parent message will be prepared' : 'No WhatsApp consent: please call the parent'} />
              ))}
            </List>
            {error && <Banner status="error" title={error} />}
            <HStack gap={2} wrap="wrap">
              <Button label={`Mark ${count} absent and close`} variant="primary" isLoading={busy} onClick={() => confirm(preview)} />
              <Button label="Go back" onClick={() => setPreview(null)} />
            </HStack>
          </VStack>
        )}
      </Dialog>
    </>
  );
}
