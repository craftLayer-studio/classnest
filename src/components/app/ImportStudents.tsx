'use client';

import {useState} from 'react';
import {VStack, HStack} from '@astryxdesign/core/Layout';
import {Grid} from '@astryxdesign/core/Grid';
import {Text} from '@astryxdesign/core/Text';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {DateInput} from '@astryxdesign/core/DateInput';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {FileInput} from '@astryxdesign/core/FileInput';
import {List, ListItem} from '@astryxdesign/core/List';
import {Selector} from '@astryxdesign/core/Selector';
import {Step, Stepper} from '@astryxdesign/core/Stepper';
import {TextArea} from '@astryxdesign/core/TextArea';
import {
  formatINR,
  formatInstant,
  formatPhone,
  IMPORT_FIELD_LABEL,
  IMPORT_FIELDS,
  isPrivateColumn,
  matchKey,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  onlyMapped,
  problemSheet,
  readStudentSheet,
  toCsv,
  type ImportField,
  type StudentSheet,
} from '@/domain';
import type {previewImport, runImport} from '@/server/store/imports';
import {iso} from '@/lib/dates';
import {ActionButton, PageHeader, SectionCard, useAction} from '../ui';
import {SAMPLE_SHEET} from './import-sample';

type Preview = Awaited<ReturnType<typeof previewImport>>;
type Result = Awaited<ReturnType<typeof runImport>>;
type Past = {id: string; fileName: string; created: number; status: string; canUndo: boolean; toAsk: number; at: number};
type Options = {columns: (ImportField | null)[]; batchFor: Record<string, string>; defaultBatchId: string; newFeesFrom: string};

const SKIP = 'skip';
const FIELD_OPTIONS = [{value: SKIP, label: 'Do not import'}, ...IMPORT_FIELDS.map(f => ({value: f as string, label: IMPORT_FIELD_LABEL[f]}))];
const students = (n: number) => `${n} student${n === 1 ? '' : 's'}`;

function download(name: string, rows: string[][]) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], {type: 'text/csv;charset=utf-8'}));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Step 1: the pasted cells or a CSV file. The text is read in the browser and never sent as a whole. */
function PasteStep({isDemo, onRead}: {isDemo: boolean; onRead: (sheet: StudentSheet, fileName: string) => void}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  function read(value: string, fileName: string) {
    const sheet = value.length > MAX_IMPORT_BYTES ? null : readStudentSheet(value);
    if (value.startsWith('PK')) setError('This is an Excel file. Open it, select the cells, copy them and paste them here.');
    else if (!sheet) setError('This sheet is larger than 2 MB. Split it and import it in parts.');
    else if (sheet.rows.length === 0) setError('No rows found. Copy the header row and the rows below it.');
    else if (sheet.rows.length > MAX_IMPORT_ROWS) setError(`This sheet has ${sheet.rows.length} rows. One import can have ${MAX_IMPORT_ROWS}. Split it and import it in parts.`);
    else onRead(sheet, fileName);
  }

  return (
    <SectionCard title="Paste your student sheet" actions={isDemo && <Button label="Fill in an example" size="sm" onClick={() => setText(SAMPLE_SHEET)} />}>
      <VStack gap={4}>
        <Text color="secondary">In Excel or Google Sheets, select the cells with the header row, copy them, and paste them below.</Text>
        <TextArea
          label="Copied cells"
          value={text}
          onChange={setText}
          rows={8}
          width="100%"
          hasSpellCheck={false}
          placeholder={'Student Name\tMobile No\tClass\tPending\nMyra Khan\t98260 12345\tClass 10\t4,000'}
        />
        {error && <Banner status="error" title={error} />}
        <HStack gap={3} wrap="wrap" vAlign="end">
          <Button label="Continue" variant="primary" isDisabled={!text.trim()} onClick={() => read(text, 'Pasted cells')} />
          <FileInput
            label="Or choose a CSV file"
            accept=".csv,.tsv,.txt,text/csv"
            value={null}
            onChange={async f => {
              const file = Array.isArray(f) ? f[0] : f;
              if (file) read(await file.text(), file.name.slice(0, 120));
            }}
          />
        </HStack>
        <Text type="supporting" color="secondary">Needed: student name, parent&apos;s mobile, and a class or batch. Up to {MAX_IMPORT_ROWS} rows. Nothing is saved until you have seen the result.</Text>
      </VStack>
    </SectionCard>
  );
}

function Columns({sheet, columns, onChange}: {sheet: StudentSheet; columns: Options['columns']; onChange: (c: Options['columns']) => void}) {
  const hidden = sheet.headers.filter((h, i) => isPrivateColumn(h) || columns[i] === null);
  return (
    <SectionCard title="Your columns">
      <VStack gap={3}>
        <Grid columns={{minWidth: 220, max: 3, repeat: 'fit'}} gap={3}>
          {sheet.headers.map((h, i) =>
            isPrivateColumn(h) ? null : (
              <Selector
                key={i}
                label={h}
                description={`First row: ${sheet.rows[0]?.cells[i] || 'empty'}`}
                options={FIELD_OPTIONS}
                value={columns[i] ?? SKIP}
                onChange={v => onChange(columns.map((c, at) => (at === i ? (v === SKIP ? null : (v as ImportField)) : c === v ? null : c)))}
                width="100%"
              />
            ),
          )}
        </Grid>
        {hidden.length > 0 && <Banner status="info" title={`Not imported: ${hidden.join(', ')}`} description="These columns stay on your device. ClassNest never takes Aadhaar, religion, category, address, email or date of birth." />}
      </VStack>
    </SectionCard>
  );
}

function BatchesAndFees({preview, batches, options, today, onChange}: {preview: Preview | null; batches: {id: string; name: string}[]; options: Options; today: string; onChange: (o: Partial<Options>) => void}) {
  const choices = batches.map(b => ({value: b.id, label: b.name}));
  return (
    <SectionCard title="Batches and new fees">
      <Grid columns={{minWidth: 220, max: 3, repeat: 'fit'}} gap={3}>
        <Selector label="Batch for all other rows" isOptional hasClear placeholder="Choose a batch" options={choices} value={options.defaultBatchId || null} onChange={v => onChange({defaultBatchId: v ?? ''})} width="100%" />
        {preview?.classes.map(c => (
          <Selector
            key={c.text}
            label={`${c.text} (${students(c.count)})`}
            placeholder="Same as all other rows"
            options={choices}
            value={options.batchFor[matchKey(c.text)] ?? c.batchId ?? undefined}
            onChange={v => v && onChange({batchFor: {...options.batchFor, [matchKey(c.text)]: v}})}
            width="100%"
          />
        ))}
        <DateInput
          label="Also add the course fee, first due on"
          isOptional
          hasClear
          description="Leave empty to save only the dues in your sheet."
          min={iso(today)}
          value={options.newFeesFrom ? iso(options.newFeesFrom) : undefined}
          onChange={v => onChange({newFeesFrom: v ?? ''})}
          width="100%"
        />
      </Grid>
    </SectionCard>
  );
}

function PreviewRows({preview: p, newFeesFrom}: {preview: Preview; newFeesFrom: string}) {
  const noFees = p.readyCount - p.openingCount;
  return (
    <VStack gap={4}>
      <HStack gap={2} wrap="wrap">
        <Badge label={`${p.readyCount} new`} variant="success" />
        <Badge label={`${p.alreadyHereCount} already here`} variant="neutral" />
        <Badge label={`${p.problems.length} with a problem`} variant={p.problems.length ? 'warning' : 'neutral'} />
      </HStack>
      {p.openingTotal > 0 && <Text weight="semibold">{`Old dues to add: ${formatINR(p.openingTotal)} for ${students(p.openingCount)}. Parents get no reminder for these until you start them.`}</Text>}
      {newFeesFrom && p.newFees > 0 && <Text weight="semibold">{`New course fees to add: ${formatINR(p.newFees)}`}</Text>}
      {!newFeesFrom && noFees > 0 && <Banner status="info" title={`${students(noFees)} will have no dues`} description="Pick a date above if you also want to add the course fee." />}
      {p.fullBatches.map(b => (
        <Banner key={b.name} status="warning" title={`${b.name} will have ${b.students} students for ${b.capacity} seats`} description="You can still import them." />
      ))}
      {p.problems.length > 0 && (
        <VStack gap={1}>
          <Text type="label">These rows are not imported</Text>
          <List hasDividers density="compact">
            {p.problems.map(r => (
              <ListItem key={r.row} label={`Row ${r.row}${r.name ? `: ${r.name}` : ''}`} description={r.reasons.join('. ')} />
            ))}
          </List>
        </VStack>
      )}
      {p.alreadyHere.length > 0 && (
        <VStack gap={1}>
          <Text type="label">Already here, left as they are</Text>
          <List hasDividers density="compact">
            {p.alreadyHere.map(r => (
              <ListItem key={r.row} label={`Row ${r.row}: ${r.name}`} description={r.note} />
            ))}
          </List>
        </VStack>
      )}
      {p.ready.length > 0 && (
        <VStack gap={1}>
          <Text type="label">{p.readyCount > p.ready.length ? `New students (first ${p.ready.length} of ${p.readyCount})` : 'New students'}</Text>
          <List hasDividers density="compact">
            {p.ready.map(r => (
              <ListItem key={r.row} label={r.name} description={`${r.guardianName}, ${formatPhone(r.phone)} · ${r.batch}`} endContent={r.openingDues > 0 ? <Text weight="semibold">{formatINR(r.openingDues)}</Text> : undefined} />
            ))}
          </List>
        </VStack>
      )}
    </VStack>
  );
}

/** One consent link per new student, on the send list. Nothing is sent from here. */
function AskConsent({importId, count}: {importId: string; count: number}) {
  return (
    <ActionButton
      label="Prepare consent links"
      variant="primary"
      action="import-consent"
      body={{importId}}
      confirmText={`Put ${count === 1 ? '1 consent link' : `${count} consent links`} on the send list? You then send them one by one from your WhatsApp.`}
      done={r => (r.prepared ? `${r.prepared} consent links are on the send list` : 'All consent links are on the send list already')}
    />
  );
}

function DoneStep({result, sheet, onAgain}: {result: Result; sheet: ReturnType<typeof onlyMapped>; onAgain: () => void}) {
  return (
    <SectionCard title={result.created > 0 ? `${students(result.created)} added` : 'No new students'}>
      <VStack gap={4}>
        <Text>
          {result.alreadyHere > 0 ? `${result.alreadyHere} were already here. ` : ''}
          {result.openingTotal > 0 ? `Old dues of ${formatINR(result.openingTotal)} are on the Fees page. ` : ''}
          {result.created > 0 ? 'Parents have not agreed to anything yet, so these students wait for consent.' : ''}
        </Text>
        {result.problems.length > 0 && (
          <Banner
            status="warning"
            title={`${result.problems.length} row${result.problems.length === 1 ? ' was' : 's were'} not imported`}
            description="Download them with the reason, correct them, and paste them again. Rows that are already here are never added twice."
            endContent={<Button label="Download these rows" size="sm" onClick={() => download('classnest-rows-to-correct.csv', problemSheet(sheet, result.problems))} />}
          />
        )}
        <HStack gap={2} wrap="wrap">
          {result.importId && <AskConsent importId={result.importId} count={result.created} />}
          <Button label="See who owes what" href="/app/fees" />
          <Button label="Open students" href="/app/students" />
          <Button label="Import another sheet" variant="ghost" onClick={onAgain} />
        </HStack>
      </VStack>
    </SectionCard>
  );
}

export function ImportStudents({isDemo, today, batches, past}: {isDemo: boolean; today: string; batches: {id: string; name: string}[]; past: Past[]}) {
  const [source, setSource] = useState<{sheet: StudentSheet; fileName: string} | null>(null);
  const [options, setOptions] = useState<Options>({columns: [], batchFor: {}, defaultBatchId: '', newFeesFrom: ''});
  const [preview, setPreview] = useState<Preview | null>(null);
  const [isStale, setIsStale] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const {run, busy, error, setError} = useAction();
  const step = result ? 2 : source ? 1 : 0;

  const body = (s: NonNullable<typeof source>, o: Options) => ({...onlyMapped(s.sheet, o.columns), fileName: s.fileName, batchFor: o.batchFor, defaultBatchId: o.defaultBatchId, newFeesFrom: o.newFeesFrom});

  async function check(s: NonNullable<typeof source>, o: Options) {
    const r = await run('import-preview', body(s, o));
    if (!r) return;
    setPreview(r as unknown as Preview);
    setIsStale(false);
  }

  function change(o: Partial<Options>) {
    setOptions({...options, ...o});
    setIsStale(true);
  }

  async function start(sheet: StudentSheet, fileName: string) {
    const s = {sheet, fileName};
    const o = {columns: sheet.columns, batchFor: {}, defaultBatchId: batches.length === 1 ? batches[0].id : '', newFeesFrom: ''};
    setSource(s);
    setOptions(o);
    setPreview(null);
    await check(s, o);
  }

  function again() {
    setSource(null);
    setPreview(null);
    setResult(null);
    setError(null);
  }

  if (batches.length === 0) {
    return (
      <VStack gap={6}>
        <PageHeader title="Import students" />
        <EmptyState title="Add a batch first" description="Every student goes into a batch. Add your courses and batches, then come back with your sheet." actions={<Button label="Add a batch" variant="primary" href="/app/batches" />} />
      </VStack>
    );
  }

  return (
    <VStack gap={6}>
      <PageHeader title="Import students" description="Bring in your student sheet and what each parent still owes." actions={<Button label="Back to students" href="/app/students" />} />
      <Stepper activeStep={step} label="Import steps">
        <Step step={0} label="Paste" />
        <Step step={1} label="Check" />
        <Step step={2} label="Done" />
      </Stepper>

      {step === 0 && <PasteStep isDemo={isDemo} onRead={start} />}

      {step === 1 && source && (
        <>
          <Columns sheet={source.sheet} columns={options.columns} onChange={columns => change({columns})} />
          <BatchesAndFees preview={preview} batches={batches} options={options} today={today} onChange={change} />
          <SectionCard title={`Check ${source.sheet.rows.length} rows`}>
            <VStack gap={4}>
              {error && <Banner status="error" title={error} />}
              {preview && !isStale && <PreviewRows preview={preview} newFeesFrom={options.newFeesFrom} />}
              {isStale && <Text color="secondary">You changed something. Check the rows again before you import.</Text>}
              <HStack gap={2} wrap="wrap">
                {preview && !isStale ? (
                  <Button
                    label={`Import ${students(preview.readyCount)}`}
                    variant="primary"
                    isLoading={busy}
                    isDisabled={preview.readyCount === 0}
                    onClick={async () => {
                      const r = await run('import-run', body(source, options));
                      if (r) setResult(r as unknown as Result);
                    }}
                  />
                ) : (
                  <Button label="Check again" variant="primary" isLoading={busy} onClick={() => check(source, options)} />
                )}
                <Button label="Start over" variant="ghost" onClick={again} />
              </HStack>
            </VStack>
          </SectionCard>
        </>
      )}

      {result && source && <DoneStep result={result} sheet={onlyMapped(source.sheet, options.columns)} onAgain={again} />}

      {past.length > 0 && (
        <SectionCard title="Earlier imports">
          <List hasDividers density="compact">
            {past.map(p => (
              <ListItem
                key={p.id}
                label={`${students(p.created)} from ${p.fileName}`}
                description={`${formatInstant(p.at)}${p.status === 'undone' ? ' · undone' : ''}`}
                endContent={
                  <HStack gap={2} wrap="wrap" hAlign="end">
                    {p.toAsk > 0 && result?.importId !== p.id && <AskConsent importId={p.id} count={p.toAsk} />}
                    {p.canUndo && (
                      <ActionButton
                        label="Undo"
                        size="sm"
                        action="import-undo"
                        body={{importId: p.id}}
                        confirmText={`Remove the ${students(p.created)} of this import and their dues? This works for 24 hours, while they have no payment and no attendance.`}
                        done={r => `${students(Number(r.removed))} removed`}
                      />
                    )}
                  </HStack>
                }
              />
            ))}
          </List>
        </SectionCard>
      )}
    </VStack>
  );
}
