import {useWork} from '../work/context';
import React, { useState } from 'react';
import { Download } from 'lucide-react-native';
import { Act, Line, Page, Status, T, Tabs } from '../ui';
import { notify, type Row } from '../data';
import { Records } from '../owner/Display';
import {
  HospitalScope,
  downloadHospitalBinary,
  useHospitalPaginated,
  type HospitalScopeValue,
} from './shared';

const REPORT_CATEGORIES: Record<string, Array<{ key: string; label: string }>> = {
  Patients: [
    { key: 'daily-patient-registration', label: 'Daily registrations' },
    { key: 'new-patients', label: 'New patients' },
    { key: 'returning-patients', label: 'Returning patients' },
    { key: 'patient-visits', label: 'Patient visits' },
  ],
  Appointments: [
    { key: 'appointments', label: 'All appointments' },
    { key: 'cancelled-appointments', label: 'Cancelled' },
    { key: 'no-show-appointments', label: 'No-show' },
  ],
  Queues: [
    { key: 'doctor-wise-patients', label: 'Doctor-wise patients' },
    { key: 'doctor-wise-queue', label: 'Doctor-wise queue' },
    { key: 'waiting-time', label: 'Waiting time' },
    { key: 'completed-consultations', label: 'Completed consultations' },
  ],
  Revisits: [
    { key: 'upcoming-revisits', label: 'Upcoming revisits' },
    { key: 'missed-revisits', label: 'Missed revisits' },
    { key: 'revisit-completion', label: 'Completed revisits' },
  ],
  Collections: [
    { key: 'daily-collections', label: 'Daily collections' },
    { key: 'receptionist-wise-collections', label: 'Receptionist-wise' },
    { key: 'payment-methods', label: 'Payment methods' },
    { key: 'pending-payments', label: 'Pending payments' },
    { key: 'refunds', label: 'Refunds' },
  ],
};

export function HospitalReports() {
  const [category, setCategory] = useState('Patients');
  const [reportKey, setReportKey] = useState('daily-patient-registration');

  return (
    <Page title="Hospital operational reports" subtitle="Preview and export 19 operational reports (CSV, XLSX, PDF)">
      <HospitalScope dates doctorFilter>
        {(scope) => (
          <ReportsBody
            scope={scope}
            category={category}
            setCategory={(cat) => {
              setCategory(cat);
              setReportKey(REPORT_CATEGORIES[cat][0].key);
            }}
            reportKey={reportKey}
            setReportKey={setReportKey}
          />
        )}
      </HospitalScope>
    </Page>
  );
}

function ReportsBody({
  scope,
  category,
  setCategory,
  reportKey,
  setReportKey,
}: {
  scope: HospitalScopeValue;
  category: string;
  setCategory: (c: string) => void;
  reportKey: string;
  setReportKey: (k: string) => void;
}) {
  const items = REPORT_CATEGORIES[category] || [];
  const activeItem = items.find((i) => i.key === reportKey) || items[0];
  const q = useHospitalPaginated(`/hospital/reports/${activeItem.key}`, { ...scope.params, limit: 50 });

  const exportFile = (fmt: 'csv' | 'xlsx' | 'pdf') => {
    const mime =
      fmt === 'csv'
        ? 'text/csv'
        : fmt === 'xlsx'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'application/pdf';
    void downloadHospitalBinary(
      `/hospital/reports/${activeItem.key}`,
      `${activeItem.key}-${scope.fromDate}-to-${scope.toDate}.${fmt}`,
      mime,
      { ...scope.params, format: fmt },
    ).catch((e) => notify(e?.message || 'Report export failed', 'error'));
  };

  return (
    <>
      <Tabs items={Object.keys(REPORT_CATEGORIES)} value={category} onChange={setCategory} />
      <Tabs
        items={items.map((i) => i.label)}
        value={activeItem.label}
        onChange={(lbl) => {
          const found = items.find((i) => i.label === lbl);
          if (found) setReportKey(found.key);
        }}
      />
      {useWork().active?.permissions.includes('hospital.reports.export')&&<Line>
        <Act label="Export CSV" icon={Download} kind="outline" onPress={() => exportFile('csv')} />
        <Act label="Export Excel" icon={Download} kind="outline" onPress={() => exportFile('xlsx')} />
        <Act label="Export PDF" icon={Download} kind="solid" onPress={() => exportFile('pdf')} />
      </Line>}
      <Status query={q}>
        {q.data && (
          <Records
            rows={(q.data.data || []) as Row[]}
            empty="No records found for this report"
            columns={(q.data.columns || []).slice(0, 7)}
          />
        )}
      </Status>
    </>
  );
}
