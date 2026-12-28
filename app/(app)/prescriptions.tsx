import { useShopAction } from '@/workspace/work/context';
import { useState, useEffect } from 'react';
import { Image, Platform, ScrollView } from 'react-native';
import type { DocumentPickerAsset } from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  Page,
  Line,
  Col,
  Panel,
  T,
  Tabs,
  Dialog,
  Fields,
  Field,
  Problem,
  Act,
  Table,
  Status,
  Badge,
  go,
  Pager,
} from '@/workspace/ui';
import { useJob, useGet, api, keyOf, date, type Row } from '@/workspace/data';
import { pick } from '@/workspace/files';
import { MedicineSearch } from '@/workspace/MedicineSearch';
function Original({ fileKey }: { fileKey: string }) {
  const [source, set] = useState(''),
    [pdf, type] = useState(false),
    [rotate, turn] = useState(0),
    [zoom, scale] = useState(1),
    [error, fail] = useState('');
  useEffect(() => {
    const ctrl = new AbortController();
    let clean = () => {};
    void api
      .get('/prescriptions/document/signed-proxy', {
        params: { key: fileKey },
        signal: ctrl.signal,
        responseType: Platform.OS === 'web' ? 'blob' : 'arraybuffer',
      })
      .then(({ data, headers }) => {
        if (ctrl.signal.aborted) return;
        const doc = String(headers['content-type']).includes('pdf') || /\.pdf$/i.test(fileKey);
        type(doc);
        if (Platform.OS === 'web') {
          const url = URL.createObjectURL(data);
          clean = () => URL.revokeObjectURL(url);
          set(url);
        } else {
          const file = new File(Paths.cache, 'rx-' + Date.now() + (doc ? '.pdf' : '.jpg'));
          file.create();
          file.write(new Uint8Array(data));
          clean = () => {
            if (file.exists) file.delete();
          };
          set(file.uri);
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail('The original document could not be loaded.');
      });
    return () => {
      ctrl.abort();
      clean();
    };
  }, [fileKey]);
  if (error) return <Problem error={error} />;
  if (!source) return <T>Loading original document…</T>;
  if (pdf)
    return Platform.OS === 'web' ? (
      <iframe title="Original prescription" src={source} style={{ border: 0, width: '100%', height: 460 }} />
    ) : (
      <Act
        label="Open PDF in a viewer"
        onPress={() =>
          Sharing.shareAsync(source, { mimeType: 'application/pdf' }).catch(() =>
            fail('No PDF viewer is available.'),
          )
        }
      />
    );
  return (
    <Col>
      <Line>
        <Act compact label="Zoom in" onPress={() => scale(Math.min(zoom + 0.25, 3))} />
        <Act compact label="Zoom out" onPress={() => scale(Math.max(zoom - 0.25, 0.5))} />
        <Act compact label="Rotate" onPress={() => turn(rotate + 90)} />
      </Line>
      <ScrollView horizontal>
        <Image
          source={{ uri: source }}
          style={{ width: 320 * zoom, height: 360 * zoom, transform: [{ rotate: rotate + 'deg' }] }}
          resizeMode="contain"
        />
      </ScrollView>
    </Col>
  );
}
function Review({ rx, close, can }: { rx: Row; close: () => void; can: boolean }) {
  const [items, set] = useState<Row[]>(rx.items || []),
    [notes, note] = useState(''),
    [reject, show] = useState(false),
    [reason, choose] = useState('UNREADABLE'),
    job = useJob();
  const update = (i: number, patch: Row) => set(items.map((r, j) => (i === j ? { ...r, ...patch } : r)));
  const submit = (decline: boolean) =>
    job.run(
      async () => {
        if (
          !decline &&
          items.some(
            (i) => !Number.isInteger(Number(i.prescribed_quantity)) || Number(i.prescribed_quantity) < 1,
          )
        )
          throw Error('Review each prescribed quantity.');
        await api.post(
          '/prescriptions/' + keyOf(rx) + (decline ? '/reject' : '/verify'),
          decline
            ? { rejection_reason: reason, notes }
            : {
                notes,
                item_updates: items.map((r) => ({
                  itemId: keyOf(r),
                  matchedProductId: r.matched_product_id || null,
                  prescribedQuantity: Number(r.prescribed_quantity),
                  substitutionAllowed: !!r.substitution_allowed,
                })),
              },
        );
      },
      decline ? 'Prescription rejected' : 'Prescription verified',
      close,
    );
  return (
    <Page
      title="Prescription review"
      subtitle={rx.prescription_number}
      actions={<Act label="Back to queue" kind="outline" onPress={close} />}
    >
      <Panel>
        <T bold>
          {rx.doctor_name_snapshot} · {rx.doctor_registration_number_snapshot}
        </T>
        {rx.patient_id && (
          <Act label="Medication history" onPress={() => go('/patients/' + rx.patient_id + '/medications')} />
        )}
        {rx.document_url ? <Original fileKey={rx.document_url} /> : <T>Manual transcription</T>}
      </Panel>
      {items.map((r, i) => (
        <Panel key={keyOf(r) || i}>
          <T bold>
            {i + 1}. {r.prescribed_name || r.raw_text}
          </T>
          <T muted>
            {r.dosage} {r.frequency} {r.duration}
          </T>
          <Field
            label="Prescribed quantity"
            number
            value={String(r.prescribed_quantity ?? '')}
            onChange={(v) => update(i, { prescribed_quantity: v })}
          />
          <MedicineSearch
            label="Match medicine"
            onPick={({ product }) => update(i, { matched_product_id: product.id, match: product.name })}
          />
          <T>{r.match || r.matched_product_id || 'Unmatched'}</T>
          <T bold>Substitution</T>
          <Tabs
            items={['Prohibited', 'Allowed']}
            value={r.substitution_allowed ? 'Allowed' : 'Prohibited'}
            onChange={(v) => update(i, { substitution_allowed: v === 'Allowed' })}
          />
        </Panel>
      ))}
      {can && (
        <>
          <Field label="Pharmacist notes" multiline value={notes} onChange={note} />
          <Problem error={job.error} />
          <Line>
            <Act label="Reject" kind="danger" onPress={() => show(true)} />
            <Act label="Verify prescription" busy={job.pending} onPress={() => submit(false)} />
          </Line>
        </>
      )}
      <Dialog
        title={'Reject ' + (rx.prescription_number || 'prescription') + '?'}
        open={reject}
        close={() => show(false)}
      >
        <Tabs
          items={[
            'UNREADABLE',
            'EXPIRED',
            'INVALID',
            'MISSING_DOCTOR_DETAILS',
            'MEDICINE_UNCLEAR',
            'DUPLICATE_SUSPECTED',
            'OTHER',
          ]}
          value={reason}
          onChange={choose}
        />
        <Problem error={job.error} />
        <Act label="Confirm rejection" busy={job.pending} kind="danger" onPress={() => submit(true)} />
      </Dialog>
    </Page>
  );
}
export default function Prescriptions() {
  const [status, filter] = useState('NEEDS_REVIEW'),
    [open, show] = useState(false),
    [file, select] = useState<DocumentPickerAsset | null>(null),
    [v, set] = useState<Row>({}),
    [id, review] = useState(''),
    [page, setPage] = useState(1),
    job = useJob();
  const queue = useGet('/prescriptions', { status: status === 'ALL' ? undefined : status, page, limit: 25 }),
    rx = useGet('/prescriptions/' + id, undefined, !!id);
  const can = useShopAction('medical.dispense');
  const upload = () =>
    job.run(
      async () => {
        if (
          !v.doctor_name ||
          !v.doctor_registration_number ||
          !v.raw_text ||
          !Number.isInteger(+v.quantity) ||
          +v.quantity < 1
        )
          throw Error('Enter doctor details, medicine and a positive quantity.');
        const payload = new FormData();
        payload.append('doctor_name', v.doctor_name);
        payload.append('doctor_registration_number', v.doctor_registration_number);
        payload.append(
          'items_json',
          JSON.stringify([
            {
              raw_text: v.raw_text,
              prescribed_name: v.raw_text,
              prescribed_quantity: Number(v.quantity),
              substitution_allowed: false,
            },
          ]),
        );
        if (file)
          payload.append(
            'file',
            file.file ?? ({ uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob),
          );
        await api.post('/prescriptions', payload, { headers: { 'Content-Type': 'multipart/form-data' } });
      },
      'Prescription uploaded',
      () => {
        show(false);
        set({});
        select(null);
      },
    );
  if (id)
    return (
      <Status query={rx}>{rx.data && <Review rx={rx.data} close={() => review('')} can={can} />}</Status>
    );
  return (
    <Page
      title="Prescriptions"
      subtitle="Review prescriptions and approve medicines for dispensing."
      actions={
        can && (
          <Act
            label="Upload New Prescription"
            onPress={() => {
              job.clear();
              show(true);
            }}
          />
        )
      }
    >
      {can&&<Panel><T bold>Hospital patient or handwritten prescription?</T><T muted>Use the visit queue or patient ID to attach medicines to the hospital chart.</T><Act label="Open hospital dispensing queue" kind="outline" onPress={()=>go('/work/pharmacy')}/></Panel>}
      <Tabs
        items={['NEEDS_REVIEW', 'VERIFIED', 'PARTIALLY_DISPENSED', 'DISPENSED', 'REJECTED', 'ALL']}
        value={status}
        onChange={(v) => {
          filter(v);
          setPage(1);
        }}
      />
      {!open && <Problem error={job.error} />}
      <Status query={queue}>
        <Table
          data={queue.data?.prescriptions || []}
          columns={[
            ['Rx Number', (r) => r.prescription_number],
            ['Doctor', (r) => r.doctor_name_snapshot],
            ['Date', (r) => date(r.prescribed_at)],
            ['Status', (r) => <Badge>{r.status?.replaceAll('_', ' ')}</Badge>],
            ['Items', (r) => r.items?.length ?? r.item_count],
            ['Assigned pharmacist', (r) => (r.assigned_to ? 'Assigned' : 'Unassigned')],
            [
              'Actions',
              (r) => (
                <Line>
                  {!r.assigned_to && can && (
                    <Act
                      compact
                      kind="outline"
                      label="Claim"
                      busy={job.pending}
                      onPress={() =>
                        job.run(() => api.post('/prescriptions/' + keyOf(r) + '/claim'), 'Assigned')
                      }
                    />
                  )}
                  <Act label="Review" compact onPress={() => review(keyOf(r))} />
                </Line>
              ),
              1.7,
            ],
          ]}
        />
        <Pager page={page} pages={Math.ceil((queue.data?.total || 0) / 25)} setPage={setPage} />
      </Status>
      <Dialog title="Upload prescription" open={open} close={() => show(false)}>
        <Fields
          spec={[
            ['doctor_name', 'Doctor name'],
            ['doctor_registration_number', 'Registration number'],
            ['raw_text', 'Prescribed medicine'],
            ['quantity', 'Quantity', 'number'],
          ]}
          values={v}
          set={set}
        />
        <Act
          label={file?.name || 'Select image or PDF'}
          kind="outline"
          onPress={() => job.run(async () => select(await pick(['image/*', 'application/pdf'])))}
        />
        <Problem error={job.error} />
        <Act label="Submit" busy={job.pending} onPress={upload} />
      </Dialog>
    </Page>
  );
}
