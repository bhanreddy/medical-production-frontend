import React, { useState } from 'react';
import { Download, Plus } from 'lucide-react-native';
import { useAuthStore } from '@/stores/authStore';
import { Act, Dialog, Field, Line, Page, Pager, Problem, Status, T, Tabs, grow } from '../ui';
import { notify, useJob, type Row } from '../data';
import { Records } from '../owner/Display';
import { amount, paise } from '../owner/model';
import {
  HospitalScope,
  downloadHospitalBinary,
  hospitalWrite,
  useHospitalPaginated,
  useHospitalQuery,
  type HospitalScopeValue,
} from './shared';

export function HospitalBilling() {
  const [tab, setTab] = useState<'Invoices' | 'Pending' | 'Payments' | 'Refunds'>('Invoices');
  const [page, setPage] = useState(1);
  return (
    <Page title="Consultation billing & receipts" subtitle="Invoices, payments, PDF receipts, and refund requests">
      <HospitalScope dates>
        {(scope) => (
          <BillingBody scope={scope} tab={tab} setTab={setTab} page={page} setPage={setPage} />
        )}
      </HospitalScope>
    </Page>
  );
}

function BillingBody({
  scope,
  tab,
  setTab,
  page,
  setPage,
}: {
  scope: HospitalScopeValue;
  tab: 'Invoices' | 'Pending' | 'Payments' | 'Refunds';
  setTab: (t: any) => void;
  page: number;
  setPage: (p: number) => void;
}) {
  const role = useAuthStore((s) => s.user?.role);
  const isOwner = role === 'OWNER' || role === 'SUPER_ADMIN';
  const job = useJob();
  const [createOpen, setCreateOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<Row | null>(null);
  const [refundTarget, setRefundTarget] = useState<Row | null>(null);

  const invQ = useHospitalPaginated(
    tab === 'Pending' ? '/hospital/billing/pending' : '/hospital/billing/invoices',
    { ...scope.params, page, limit: 20 },
    tab === 'Invoices' || tab === 'Pending',
  );
  const payQ = useHospitalQuery<Row[]>('/hospital/billing/payments', scope.params, tab === 'Payments');
  const refQ = useHospitalQuery<Row[]>('/hospital/billing/refunds', scope.params, tab === 'Refunds');

  return (
    <>
      <Line>
        <Tabs items={['Invoices', 'Pending', 'Payments', 'Refunds']} value={tab} onChange={setTab} />
        <Act label="Generate invoice" icon={Plus} kind="solid" onPress={() => setCreateOpen(true)} />
      </Line>

      {(tab === 'Invoices' || tab === 'Pending') && (
        <Status query={invQ}>
          <Records
            rows={(invQ.data?.data || []).map((r: Row) => ({
              ...r,
              total_display: amount(r.total_payable_paise),
              paid_display: amount(r.paid_amount_paise),
              due_display: amount(r.outstanding_amount_paise),
            }))}
            empty="No consultation invoices found"
            columns={[
              'invoice_number|Invoice #',
              'invoice_date|Date',
              'patient_name|Patient',
              'doctor_name|Doctor',
              'total_display|Total',
              'paid_display|Paid',
              'due_display|Due',
              'status',
            ]}
            inline={(r) => (
              <Line>
                {r.outstanding_amount_paise > 0 && r.status !== 'CANCELLED' && (
                  <Act compact label="Collect payment" kind="solid" onPress={() => setPayTarget(r)} />
                )}
                {r.paid_amount_paise > r.refunded_amount_paise && (
                  <Act compact label="Refund" kind="outline" onPress={() => setRefundTarget(r)} />
                )}
              </Line>
            )}
          />
          {invQ.data?.pagination && (
            <Pager page={invQ.data.pagination.page} pages={invQ.data.pagination.totalPages} setPage={setPage} />
          )}
        </Status>
      )}

      {tab === 'Payments' && (
        <Status query={payQ}>
          <Records
            rows={(payQ.data || []).map((r: Row) => ({ ...r, amt: amount(r.amount_paise) }))}
            empty="No payments recorded in range"
            columns={['receipt_number|Receipt #', 'payment_date|Date', 'payment_method|Method', 'amt|Amount', 'receptionist_name|Collected by']}
            inline={(r) => (
              <Act
                compact
                label="PDF Receipt"
                icon={Download}
                kind="outline"
                onPress={() =>
                  void downloadHospitalBinary(
                    `/hospital/billing/receipts/${r.id}/pdf`,
                    `${r.receipt_number}.pdf`,
                    'application/pdf',
                  ).catch((e) => notify(e?.message || 'Failed to download receipt', 'error'))
                }
              />
            )}
          />
        </Status>
      )}

      {tab === 'Refunds' && (
        <Status query={refQ}>
          <Records
            rows={(refQ.data || []).map((r: Row) => ({ ...r, amt: amount(r.requested_amount_paise) }))}
            empty="No refund requests"
            columns={['invoice_number|Invoice #', 'patient_name|Patient', 'amt|Amount', 'refund_method|Method', 'reason', 'status']}
            inline={(r) =>
              isOwner && r.status === 'PENDING_APPROVAL' ? (
                <Line>
                  <Act
                    compact
                    label="Approve"
                    kind="solid"
                    busy={job.pending}
                    onPress={() =>
                      job.run(() => hospitalWrite(`/hospital/billing/refunds/${r.id}/review`, 'post', { action: 'APPROVE' }), 'Refund approved.')
                    }
                  />
                  <Act
                    compact
                    label="Reject"
                    kind="quiet"
                    busy={job.pending}
                    onPress={() =>
                      job.run(() => hospitalWrite(`/hospital/billing/refunds/${r.id}/review`, 'post', { action: 'REJECT' }), 'Refund rejected.')
                    }
                  />
                </Line>
              ) : null
            }
          />
        </Status>
      )}

      {createOpen && <GenerateInvoiceModal scope={scope} onClose={() => setCreateOpen(false)} />}
      {payTarget && <CollectPaymentModal invoice={payTarget} onClose={() => setPayTarget(null)} />}
      {refundTarget && <RequestRefundModal invoice={refundTarget} onClose={() => setRefundTarget(null)} />}
    </>
  );
}

function GenerateInvoiceModal({ scope, onClose }: { scope: HospitalScopeValue; onClose: () => void }) {
  const job = useJob();
  const [visitId, setVisitId] = useState('');
  const [regFee, setRegFee] = useState('');
  const visitsQ = useHospitalPaginated('/hospital/visits', { hospital_id: scope.hospitalId, branch_id: scope.branchId, limit: 20 });
  const unbilled = (visitsQ.data?.data || []).filter((v: Row) => !v.invoice_id && v.visit_status !== 'CANCELLED');

  return (
    <Dialog open title="Generate consultation invoice" close={onClose}>
      <Problem error={job.error} />
      {unbilled.length > 0 ? (
        <Tabs
          items={unbilled.slice(0, 6).map((v: Row) => `${v.visit_number} · ${v.patient_name}`)}
          value={
            (() => {
              const m = unbilled.find((v: Row) => v.id === visitId);
              return m ? `${m.visit_number} · ${m.patient_name}` : '';
            })()
          }
          onChange={(label) => {
            const m = unbilled.find((v: Row) => `${v.visit_number} · ${v.patient_name}` === label);
            if (m) setVisitId(m.id);
          }}
        />
      ) : (
        <T muted>No unbilled active visits found.</T>
      )}
      <Field label="Optional registration fee (INR)" value={regFee} onChange={setRegFee} />
      <Line>
        <Act label="Close" kind="outline" onPress={onClose} />
        <Act
          label="Generate invoice"
          kind="solid"
          busy={job.pending}
          onPress={() =>
            job.run(
              async () => {
                if (!visitId) throw Error('Select a visit.');
                const feePaise = regFee.trim() ? paise(regFee.trim()) : 0;
                await hospitalWrite('/hospital/billing/invoices', 'post', {
                  hospital_id: scope.hospitalId,
                  branch_id: scope.branchId,
                  visit_id: visitId,
                  include_registration_fee: feePaise > 0,
                  registration_fee_paise: feePaise,
                });
                onClose();
              },
              'Consultation invoice generated.',
            )
          }
        />
      </Line>
    </Dialog>
  );
}

function CollectPaymentModal({ invoice, onClose }: { invoice: Row; onClose: () => void }) {
  const job = useJob();
  const [method, setMethod] = useState<'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER'>('CASH');
  const [rupees, setRupees] = useState(() => (Number(invoice.outstanding_amount_paise) / 100).toFixed(2));
  const [ref, setRef] = useState('');

  return (
    <Dialog open title={`Collect payment · ${invoice.invoice_number}`} close={onClose}>
      <Problem error={job.error} />
      <T muted>Outstanding balance: {amount(invoice.outstanding_amount_paise)}</T>
      <Tabs items={['CASH', 'UPI', 'CARD', 'BANK_TRANSFER']} value={method} onChange={(m) => setMethod(m as any)} />
      <Field label="Amount (INR)" value={rupees} onChange={setRupees} />
      <Field label="Reference / Transaction ID (optional)" value={ref} onChange={setRef} />
      <Line>
        <Act label="Close" kind="outline" onPress={onClose} />
        <Act
          label="Record payment"
          kind="solid"
          busy={job.pending}
          onPress={() =>
            job.run(
              async () => {
                const amtPaise = paise(rupees.trim());
                await hospitalWrite('/hospital/billing/payments', 'post', {
                  invoice_id: invoice.id,
                  idempotency_key: `pay-${invoice.id}-${Date.now()}`,
                  payments: [{ payment_method: method, amount_paise: amtPaise, reference_number: ref || null }],
                });
                onClose();
              },
              'Payment recorded.',
            )
          }
        />
      </Line>
    </Dialog>
  );
}

function RequestRefundModal({ invoice, onClose }: { invoice: Row; onClose: () => void }) {
  const job = useJob();
  const maxPaise = Number(invoice.paid_amount_paise) - Number(invoice.refunded_amount_paise);
  const [rupees, setRupees] = useState(() => (maxPaise / 100).toFixed(2));
  const [method, setMethod] = useState<'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER'>('CASH');
  const [reason, setReason] = useState('');

  return (
    <Dialog open title={`Request refund · ${invoice.invoice_number}`} close={onClose}>
      <Problem error={job.error} />
      <T muted>Eligible refundable paid balance: {amount(maxPaise)}</T>
      <Tabs items={['CASH', 'UPI', 'CARD', 'BANK_TRANSFER']} value={method} onChange={(m) => setMethod(m as any)} />
      <Field label="Refund amount (INR)" value={rupees} onChange={setRupees} />
      <Field label="Reason *" value={reason} onChange={setReason} />
      <Line>
        <Act label="Close" kind="outline" onPress={onClose} />
        <Act
          label="Submit refund request"
          kind="solid"
          busy={job.pending}
          onPress={() =>
            job.run(
              async () => {
                await hospitalWrite('/hospital/billing/refunds', 'post', {
                  invoice_id: invoice.id,
                  requested_amount_paise: paise(rupees.trim()),
                  refund_method: method,
                  reason,
                });
                onClose();
              },
              'Refund request submitted for Owner approval.',
            )
          }
        />
      </Line>
    </Dialog>
  );
}
