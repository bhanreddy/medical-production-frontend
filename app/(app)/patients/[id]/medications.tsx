import { ShieldAlert, Pill, Plus } from 'lucide-react-native';
import { Stats } from '@/workspace/Metrics';
import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useGet, api, useJob, useRole, date, type Row } from '@/workspace/data';
import { Act, Page, Panel, T, Line, useSpace, Dialog, Fields, Status, Problem, Badge } from '@/workspace/ui';
export default function History() {
  const { width, c, subtle } = useSpace(),
    { id } = useLocalSearchParams<{ id: string }>(),
    path = '/patients/' + id,
    history = useGet(path + '/medication-history'),
    [open, show] = useState(false),
    [v, set] = useState<Row>({}),
    job = useJob(),
    role = useRole();
  return (
    <Page
      title="Medication history"
      subtitle={
        'Patient: ' +
        (history.data?.patientName || '—') +
        ' | Complete dispensing timeline and allergy alerts.'
      }
      actions={
        ['OWNER', 'SUPER_ADMIN', 'PHARMACIST'].includes(role || '') && (
          <Act
            label="Record Patient Allergy"
            kind="danger"
            icon={Plus}
            onPress={() => {
              set({ severity: 'MODERATE', allergen_type: 'INGREDIENT' });
              show(true);
            }}
          />
        )
      }
    >
      <Status query={history}>
        <Stats
          items={[
            ['Recorded allergies', history.data?.allergies?.length || 0],
            ['Active medications (60 days)', history.data?.activeMedications?.length || 0],
            ['Total dispensing events', history.data?.dispensingTimeline?.length || 0],
          ]}
        />
        {history.data?.allergies?.length > 0 && (
          <Panel style={{ backgroundColor: c.dangerLight }}>
            <Line>
              <ShieldAlert size={18} color={c.danger} />
              <T bold color={c.danger}>
                Active Recorded Patient Allergies
              </T>
            </Line>
            <Line>
              {history.data?.allergies.map((r: Row) => (
                <Badge key={r.id || r._local_id || r.allergen} tone="danger">
                  {r.allergen + ' (' + r.severity + ')'}
                </Badge>
              ))}
            </Line>
          </Panel>
        )}
        <Panel>
          <Line>
            <Pill size={20} color={c.primary} />
            <T bold size={16}>
              Active Medications
            </T>
          </Line>
          {!history.data?.activeMedications?.length ? (
            <T muted size={12}>
              No active recorded medications in recent 60 days.
            </T>
          ) : (
            <Line>
              {history.data.activeMedications.map((r: Row) => (
                <Panel
                  key={r.medicineId}
                  style={{
                    padding: 12,
                    gap: 5,
                    flexBasis: width >= 768 ? '48%' : '100%',
                    backgroundColor: subtle,
                  }}
                >
                  <T bold>{r.medicineName}</T>
                  <T muted size={12}>
                    Last dispensed {date(r.lastDispensedAt)}
                  </T>
                  <T muted mono size={12}>
                    {r.sourceLabel}
                  </T>
                </Panel>
              ))}
            </Line>
          )}
        </Panel>
      </Status>
      <Dialog title="Add allergy" open={open} close={() => show(false)}>
        <Fields
          spec={[
            ['allergen', 'Allergen'],
            ['allergen_type', 'Type', '', ['INGREDIENT', 'DRUG_CLASS', 'FOOD']],
            ['severity', 'Severity', '', ['MILD', 'MODERATE', 'SEVERE', 'ANAPHYLAXIS']],
            ['reaction_text', 'Reaction', 'area'],
          ]}
          values={v}
          set={set}
        />
        <Problem error={job.error} />
        <Act
          label="Save allergy"
          disabled={!v.allergen?.trim()}
          busy={job.pending}
          onPress={() =>
            job.run(
              () => api.post(path + '/allergies', v),
              'Allergy recorded',
              () => show(false),
            )
          }
        />
      </Dialog>
    </Page>
  );
}
