import { useState } from 'react';
import Papa from 'papaparse';
import { Download, Upload } from 'lucide-react-native';
import { Page, T, Act, Line, Tabs, Table, Panel, Problem, Dialog, Badge } from '@/workspace/ui';
import { api, useJob, type Row } from '@/workspace/data';
import { save, pick, textFile } from '@/workspace/files';
import { templates, importRows, type ImportKind } from '@/workspace/importRows';
export default function ImportData() {
  const [kind, change] = useState<ImportKind>('medicines'),
    [rows, set] = useState<Row[]>([]),
    [confirm, ask] = useState(false),
    [uploadStep, advance] = useState(false),
    [result, finish] = useState<Row | null>(null),
    job = useJob();
  function reset() {
    job.clear();
    advance(false);
    set([]);
    finish(null);
    ask(false);
  }
  async function choose() {
    const file = await pick(['text/csv', 'application/csv', 'text/plain', 'application/vnd.ms-excel']);
    if (!file) return;
    const parsed = Papa.parse<Record<string, string>>(await textFile(file), {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (h) => h.trim(),
      transform: (v) => v.trim(),
    });
    if (parsed.errors.length || !parsed.data.length)
      throw Error(parsed.errors[0]?.message || 'No data rows found.');
    set(importRows(kind, parsed.data));
  }
  async function upload() {
    const { data } = await api.post('/bulk/' + kind, { [kind === 'inventory' ? 'lines' : kind]: rows });
    finish(data);
    ask(false);
    set([]);
  }
  return (
    <Page>
      <T
        bold
        size={13}
        color="#87580c"
        style={{
          padding: 12,
          borderRadius: 10,
          backgroundColor: '#FFF6DC',
          borderColor: '#eeb951',
          borderWidth: 1,
        }}
      >
        This cannot be undone. Review your CSV carefully before confirming.
      </T>
      <T bold size={24}>
        Import data
      </T>
      <Tabs
        items={Object.keys(templates)}
        value={kind}
        onChange={(v) => {
          if (!job.pending) {
            reset();
            change(v as ImportKind);
          }
        }}
      />
      <Panel>
        <Problem error={!confirm && job.error} />
        {result ? (
          <>
            <T bold>Import completed</T>
            <Line>
              <Badge tone="success">Imported {result.success}</Badge>
              <Badge tone="warning">Failed {result.failed}</Badge>
            </Line>
            {result.errors?.map((error: Row | string, i: number) => (
              <T key={i}>{typeof error === 'string' ? error : JSON.stringify(error)}</T>
            ))}
            <Act label="Import another file" onPress={reset} />
          </>
        ) : !uploadStep ? (
          <>
            <T bold>Step 1: Download a template and fill columns in Excel.</T>
            <Line>
              <Act
                label="Download template"
                kind="outline"
                icon={Download}
                onPress={() =>
                  job.run(() => save('import_template_' + kind + '.csv', templates[kind] + '\n', 'text/csv'))
                }
              />
              <Act label="Next" onPress={() => advance(true)} />
            </Line>
          </>
        ) : !rows.length ? (
          <>
            <T muted>Step 2: Upload your filled CSV.</T>
            <Line>
              <Act label="Back" kind="outline" disabled={job.pending} onPress={() => advance(false)} />
              <Act label="Choose CSV" icon={Upload} busy={job.pending} onPress={() => job.run(choose)} />
            </Line>
          </>
        ) : (
          <>
            <T bold>Step 3: Preview (first 10 rows)</T>
            <Table
              data={rows.slice(0, 10)}
              columns={Object.keys(rows[0]).map((k) => [
                k.replaceAll('_', ' '),
                (r: Row) => String(r[k] ?? '—'),
              ])}
            />
            <Line>
              <Act label="Choose another file" kind="outline" onPress={() => set([])} />
              <Act label="Continue" onPress={() => ask(true)} />
            </Line>
          </>
        )}
      </Panel>
      <Dialog
        open={confirm}
        title={'Step 4: Confirm import of ' + rows.length + ' rows'}
        close={() => {
          if (!job.pending) ask(false);
        }}
      >
        <T>
          Import {rows.length} rows into {kind}? This cannot be undone.
        </T>
        <Problem error={job.error} />
        <Act label="Confirm import" busy={job.pending} onPress={() => job.run(upload, 'Import completed')} />
      </Dialog>
    </Page>
  );
}
