import React, { useState } from 'react';
import { Act, Dialog, Field, Line, Page, Problem, Status, T } from '../ui';
import { useJob, type Row } from '../data';
import { Stats } from '../Metrics';
import { Records, Section, Split } from '../owner/Display';
import { amount, paise } from '../owner/model';
import { HospitalScope, hospitalWrite, useHospitalQuery, type HospitalScopeValue } from './shared';

export function HospitalCollections() {
  return (
    <Page title="Daily collections & reconciliation" subtitle="Cash, UPI, Card, Bank totals, and end-of-day cash reconciliation">
      <HospitalScope dates>
        {(scope) => <CollectionsBody scope={scope} />}
      </HospitalScope>
    </Page>
  );
}

function CollectionsBody({ scope }: { scope: HospitalScopeValue }) {
  const job = useJob();
  const [reconOpen, setReconOpen] = useState(false);
  const [openingCash, setOpeningCash] = useState('0');
  const [actualCash, setActualCash] = useState('0');
  const [discReason, setDiscReason] = useState('');

  const dailyQ = useHospitalQuery('/hospital/collections/daily', scope.params);
  const reconQ = useHospitalQuery<Row[]>('/hospital/collections/reconciliation', { hospital_id: scope.hospitalId });
  const d = dailyQ.data;

  return (
    <>
      <Line>
        <Act label="Submit cash reconciliation" kind="solid" onPress={() => setReconOpen(true)} />
      </Line>
      <Status query={dailyQ}>
        {d && (
          <>
            <Stats
              items={[
                ['Total received', amount(d.total_payments_received_paise)],
                ['Cash', amount(d.cash_collections_paise)],
                ['UPI / Card / Bank', amount(d.upi_collections_paise + d.card_collections_paise + d.bank_collections_paise)],
                ['Net after refunds', amount(d.net_collections_paise), `${amount(d.pending_consultation_payments_paise)} pending`],
              ]}
            />
            <Split>
              <Section title="Receptionist-wise collections">
                <Records
                  rows={(d.receptionist_wise_collections || []).map((r: Row) => ({ ...r, total: amount(r.total_paise) }))}
                  empty="No receptionist collections in period"
                  columns={['name|Receptionist', 'count|Receipts', 'total|Amount']}
                />
              </Section>
              <Section title="Doctor-wise collections">
                <Records
                  rows={(d.doctor_wise_collections || []).map((r: Row) => ({ ...r, total: amount(r.total_paise) }))}
                  empty="No doctor collections in period"
                  columns={['name|Doctor', 'count|Receipts', 'total|Amount']}
                />
              </Section>
            </Split>
          </>
        )}
      </Status>
      <Section title="Reconciliation history">
        <Status query={reconQ}>
          <Records
            rows={(reconQ.data || []).map((r: Row) => ({
              ...r,
              expected: amount(r.expected_cash_paise),
              actual: amount(r.actual_cash_paise),
              diff: amount(r.discrepancy_paise),
            }))}
            empty="No cash reconciliations submitted yet"
            columns={['reconciliation_date|Date', 'receptionist_name|Submitted by', 'expected|Expected cash', 'actual|Actual cash', 'diff|Discrepancy', 'status']}
          />
        </Status>
      </Section>

      {reconOpen && (
        <Dialog open title="Submit daily cash reconciliation" close={() => setReconOpen(false)}>
          <Problem error={job.error} />
          <T muted>Expected cash collections for period: {amount(d?.cash_collections_paise || 0)}</T>
          <Field label="Opening cash balance (INR)" value={openingCash} onChange={setOpeningCash} />
          <Field label="Actual counted cash (INR)" value={actualCash} onChange={setActualCash} />
          <Field label="Discrepancy reason (if any)" value={discReason} onChange={setDiscReason} />
          <Line>
            <Act label="Close" kind="outline" onPress={() => setReconOpen(false)} />
            <Act
              label="Submit closing"
              kind="solid"
              busy={job.pending}
              onPress={() =>
                job.run(
                  async () => {
                    await hospitalWrite('/hospital/collections/reconciliation', 'post', {
                      hospital_id: scope.hospitalId,
                      branch_id: scope.branchId,
                      reconciliation_date: scope.toDate,
                      opening_cash_paise: paise(openingCash.trim() || '0'),
                      actual_cash_paise: paise(actualCash.trim() || '0'),
                      discrepancy_reason: discReason || null,
                    });
                    setReconOpen(false);
                  },
                  'Daily cash reconciliation submitted.',
                )
              }
            />
          </Line>
        </Dialog>
      )}
    </>
  );
}
