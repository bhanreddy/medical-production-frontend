import React from 'react';
import { Plus } from 'lucide-react-native';
import { Page, Line, Status, T } from '../ui';
import { day, type Row } from '../data';
import { Stats } from '../Metrics';
import { useResource } from './api';
import { Edit } from './Forms';
import { Facts, Records, Section, Split, Scope, locationFields, type ScopeData } from './Display';
import { amount, field, positive, revenueCoverage, select } from './model';

export function Expense({ scope, hospital = false }: { scope: ScopeData; hospital?: boolean }) {
  return (
    <Edit
      label="Record expense"
      kind="solid"
      icon={Plus}
      path={
        hospital ? '/owner/hospitals/' + scope.business?.id + '/expenses' : '/owner/finance/expenses'
      }
      initial={{ ...scope.location, expense_date: day() }}
      fields={(d) => [
        ...locationFields(scope.businesses, d, true).slice(hospital ? 1 : 0),
        select(
          'category',
          'Category',
          ['rent', 'salary', 'utilities', 'supplies', 'maintenance', 'misc'],
          true,
        ),
        positive('amount_paise', 'Amount'),
        field('expense_date', 'Expense date', 'date', true),
        select('payment_mode', 'Payment method', ['cash', 'upi', 'card', 'bank_transfer'], true),
        field('description', 'Description', 'notes'),
      ]}
      note="Finalized payroll already posts salary expenses. Only enter expenses that have not been recorded."
    />
  );
}
export function Finance() {
  return (
    <Page title="Financial summary" subtitle="Accruals, cash movements and outstanding balances">
      <Scope dates>{(s) => <Summary scope={s} />}</Scope>
    </Page>
  );
}
function Summary({ scope }: { scope: ScopeData }) {
  const q = useResource('/owner/finance/summary', scope.params),
    r = q.data;
  const a = r?.accrual_summary,
    c = r?.cash_summary;
  const coverage = revenueCoverage(scope.businesses, scope.business, a?.hospital_revenue_available);
  const hospitalOnly = coverage === 'unavailable';
  return (
    <Status query={q}>
      <Line style={{ justifyContent: 'space-between' }}>
        <T bold>{scope.business?.name || 'Consolidated accounts'}</T>
        <Expense scope={scope} />
      </Line>
      {a && c && (
        <>
          <Stats
            items={[
              ['Net revenue', amount(hospitalOnly ? null : a.combined_revenue_paise)],
              ['Expenses', amount(a.combined_expenses_paise)],
              ['Net profit', amount(hospitalOnly ? null : a.net_profit_paise)],
              ['Net cash flow', amount(hospitalOnly ? null : c.net_cash_flow_paise)],
            ]}
          />
          {coverage !== 'full' && (
            <T muted>
              {hospitalOnly
                ? 'Hospital revenue, collections and profit are unavailable. Recorded expenses and salary payments appear below.'
                : 'Profit and cash flow include hospital expenses. Revenue and collections cover medical stores only.'}
            </T>
          )}
          {!!r.unclassified_receipts?.length && (
            <Section title="Payments awaiting reconciliation">
              <T>These invoices show money received without a payment method. Collections and net cash flow exclude it until you verify the amount and date.</T>
              {r.unclassified_receipts.map((item: Row) => (
                <Line key={item.sale_id} style={{ justifyContent: 'space-between' }}>
                  <T>{item.invoice_number} · {item.sale_date} · {amount(item.amount_paise)}</T>
                  <Edit label="Reconcile" title={'Reconcile ' + item.invoice_number}
                    path="/owner/finance/reconcile" submit="Record verified receipt"
                    note="Use the bank statement or register. For split payments, enter one verified amount at a time. This leaves the customer balance unchanged."
                    initial={{ amount_paise: item.amount_paise }}
                    fields={[
                      positive('amount_paise', 'Verified amount'),
                      field('received_on', 'Payment date', 'date', true),
                      select('tender', 'Payment method', ['CASH','UPI','CARD','BANK_TRANSFER'], true),
                      field('evidence', 'Statement or register reference', 'text', true, { min: 3, max: 128 }),
                    ]}
                    body={(data) => ({ ...data, sale_id: item.sale_id, expected_paise: item.amount_paise })}
                  />
                </Line>
              ))}
            </Section>
          )}
          <Split>
            <Section title="Income & expenses">
              <Facts
                row={a}
                keys={
                  hospitalOnly
                    ? [
                        'hospital_expenses_paise',
                        'non_salary_expenses_paise',
                        'employee_salary_expenses_paise',
                      ]
                    : [
                        'medical_gross_revenue_paise',
                        'medical_returns_paise',
                        'medical_net_revenue_paise',
                        'medical_cogs_paise',
                        'hospital_expenses_paise',
                        'medical_expenses_paise',
                        'non_salary_expenses_paise',
                        'employee_salary_expenses_paise',
                        'net_profit_paise',
                      ]
                }
              />
            </Section>
            <Section title="Cash flow">
              {scope.branch && (
                <T muted size={12}>
                  Collections reflect the selected branch.
                </T>
              )}
              <Facts
                row={c}
                keys={hospitalOnly ? ['paid_salaries_paise', 'non_salary_expenses_paise'] : undefined}
              />
              <T size={13} muted>
                {r.accounting_basis_notes?.payroll_no_double_count}
              </T>
            </Section>
          </Split>
          <Section title="Outstanding balances">
            <Facts row={r.liabilities_and_receivables} />
          </Section>
          <Section title="Business comparison">
            <Comparison rows={r.business_comparison} />
          </Section>
        </>
      )}
    </Status>
  );
}

function Comparison({ rows }: { rows: Row[] }) {
  return <Records rows={rows} columns={['name', 'business_type',
    ['Revenue', (b) => b.revenue_available ? amount(b.revenue_paise) : 'Unavailable'],
    'expenses_paise']} />;
}
