import QRCode from 'react-native-qrcode-svg';
import { buildUpiPaymentUri } from '@/lib/upiPaymentUri';
import { useState, useEffect } from 'react';
import { Switch } from 'react-native';
import { Download, Upload } from 'lucide-react-native';
import { AppSettingsService as prefs } from '@/services/appSettingsService';
import { useUIStore } from '@/stores/uiStore';
import { useCartStore } from '@/stores/cartStore';
import { Profile } from '@/workspace/Profile';
import { api, day, notify, useRole, useJob, useGet, type Row } from '@/workspace/data';
import {
  go,
  Page,
  Panel,
  Line,
  Col,
  Act,
  T,
  Field,
  Dialog,
  Tabs,
  Problem,
  grow,
  useSpace,
} from '@/workspace/ui';
import { save, pick, textFile } from '@/workspace/files';
function UpiSettings({ profile }: { profile: Row }) {
  const [value, update] = useState<string | null>(null),
    job = useJob();
  const vpa = (value ?? profile.upi_vpa ?? '').trim();
  const valid = /^[^\s@]+@[^\s@]+$/.test(vpa);
  return (
    <Panel>
      <T bold>Payment settings</T>
      <Col style={{ alignItems: 'center' }}>
        <T muted bold size={12}>
          LIVE PREVIEW
        </T>
        {valid ? (
          <>
            <Col style={{ padding: 12, backgroundColor: 'white' }}>
              <QRCode
                size={116}
                value={buildUpiPaymentUri({ vpa, payeeName: profile.name || 'Pharmacy', amount: 1 })}
              />
            </Col>
            <T muted size={11}>
              ₹1.00 sample. Billing uses the actual total.
            </T>
          </>
        ) : (
          <T muted>Enter a valid UPI ID to preview QR</T>
        )}
      </Col>
      <Line style={{ alignItems: 'flex-end' }}>
        <Field
          style={{ ...grow, minWidth: 145 }}
          label="UPI ID"
          placeholder="pharmacy@upi"
          value={value ?? profile.upi_vpa ?? ''}
          onChange={update}
        />
        <Act
          label="Save UPI ID"
          busy={job.pending}
          disabled={!valid || value === null}
          onPress={() =>
            job.run(
              () => api.put('/clinics/me', { upi_vpa: vpa }),
              'UPI ID saved',
              () => update(null),
            )
          }
        />
      </Line>
      <Problem error={job.error} />
    </Panel>
  );
}
export default function Settings() {
  const role = useRole(),
    owner = role === 'OWNER' || role === 'SUPER_ADMIN',
    profile = useGet('/clinics/me'),
    { width } = useSpace(),
    small = width < 1280;
  const mode = useUIStore((s) => s.glassMode),
    setMode = useUIStore((s) => s.setGlassMode),
    [expired, allow] = useState(false),
    [days, change] = useState('30'),
    job = useJob(),
    [backup, review] = useState<Row | null>(null);
  useEffect(() => {
    void prefs.getBoolean('allow_expired_sale', false).then(allow);
    void prefs.getString('alert_expiry_days', '30').then(change);
  }, []);
  async function exportData() {
    const { data } = await api.get('/backup/export');
    if (!data?.data) throw Error('The server returned an empty backup.');
    await save(
      'MedicalPOS_Cloud_Backup_' + day() + '.json',
      JSON.stringify(data, null, 2),
      'application/json',
    );
    if (data.complete === false)
      notify('Incomplete backup. Missing tables include ' + (data.missingTables || []).join(', '), 'error');
  }
  async function select() {
    const file = await pick('application/json');
    if (!file) return;
    const parsed = JSON.parse(await textFile(file));
    if (parsed.clinicId && profile.data?.id !== parsed.clinicId)
      throw Error('This backup belongs to a different clinic.');
    const tables = parsed.version === 2 ? parsed.data : parsed;
    if (
      !tables ||
      !Object.keys(tables).length ||
      Array.isArray(tables) ||
      !Object.values(tables).every(Array.isArray)
    )
      throw Error('Invalid clinic backup.');
    review({ tables, name: file.name, partial: parsed.complete === false });
  }
  return (
    <Page title="Settings" subtitle="System configuration, backups, alerts, and UPI.">
      <Line style={{ alignItems: 'flex-start', flexDirection: small ? 'column' : 'row' }}>
        <Col style={small ? { width: '100%' } : grow}>
          <Profile summary />
          {!small && profile.data && <UpiSettings profile={profile.data} />}
        </Col>
        <Col style={small ? { width: '100%' } : grow}>
          <Panel>
            <T bold>Sales rules</T>
            <Line>
              <T style={grow}>Allow expired sale</T>
              <Switch
                accessibilityLabel="Allow expired medicine sales"
                value={expired}
                onValueChange={(v) =>
                  job.run(async () => {
                    await prefs.setBoolean('allow_expired_sale', v);
                    allow(v);
                  }, 'Sale preference saved')
                }
              />
            </Line>
          </Panel>
          <Panel>
            <T bold>Stock alerts</T>
            <T muted size={12}>
              Set how many days before expiry to flag a batch.
            </T>
            <Line style={{ alignItems: 'flex-end' }}>
              <Field
                style={{ flexGrow: 1 }}
                label="Expiry alert window (days)"
                value={days}
                onChange={change}
                number
              />
              <Act
                label="Save"
                onPress={() =>
                  job.run(async () => {
                    if (!Number.isInteger(+days) || +days < 1 || +days > 365)
                      throw Error('Enter 1 to 365 days.');
                    await prefs.setString('alert_expiry_days', days);
                  }, 'Alert window saved')
                }
              />
            </Line>
          </Panel>
          {small && profile.data && <UpiSettings profile={profile.data} />}
          {owner && (
            <Panel>
              <T bold>Backup</T>
              <T muted>
                Keep exported clinic data in a secure location. A restore can replace current records.
              </T>
              <Line>
                <Act label="Export" icon={Download} busy={job.pending} onPress={() => job.run(exportData)} />
                <Act
                  label="Restore"
                  icon={Upload}
                  kind="danger"
                  disabled={!profile.data}
                  onPress={() => job.run(select)}
                />
              </Line>
            </Panel>
          )}
          <Panel>
            <T bold>Cloud backup</T>
            <T muted>Coming soon</T>
            <T size={12} muted>
              Encrypted off-device backups will appear here once configured.
            </T>
          </Panel>
          <Problem error={job.error} />
        </Col>
      </Line>
      <Line>
        {[
          ['Clinic profile', 'clinic'],
          ['Invoice settings', 'invoice'],
          ...(owner
            ? [
                ['Staff', 'users'],
                ['Billing & subscription', 'billing'],
                ['Import data', 'import'],
              ]
            : []),
        ].map(([label, id]) => (
          <Act key={id} label={label} kind="outline" onPress={() => go('/settings/' + id)} />
        ))}
      </Line>
      <Panel>
        <T bold>Appearance</T>
        <Tabs value={mode} items={['adaptive', 'lightweight']} onChange={(v) => setMode(v as typeof mode)} />
      </Panel>
      <Dialog open={!!backup} title="Restore backup?" close={() => review(null)}>
        <T>
          {backup?.name} contains {Object.keys(backup?.tables || {}).length} tables. This can overwrite data
          for {profile.data?.name}. {backup?.partial ? 'The backup is incomplete.' : ''}
        </T>
        <Problem error={job.error} />
        <Act
          label="Confirm restore"
          kind="danger"
          busy={job.pending}
          onPress={() =>
            job.run(
              async () => {
                await api.post('/backup/import', { data: backup?.tables });
                useCartStore.getState().clearCart();
              },
              'Backup restored',
              () => review(null),
            )
          }
        />
      </Dialog>
    </Page>
  );
}
