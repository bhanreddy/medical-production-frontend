import React, { useState } from 'react';
import { Plus, Building2 } from 'lucide-react-native';
import { Badge, Col, Line, Page, Panel, Reveal, Status, T, Tabs, grow, useSpace } from '../ui';
import { type Row } from '../data';
import { Edit } from './Forms';
import { Facts, Records, Section, Split } from './Display';
import { useResource } from './api';
import { field, group, modes, multi, numbers, select, toggle } from './model';

export const name = field('name', 'Name', 'text', true, { min: 2 });
export const phone = field('phone', 'Phone', 'text', false, { nullable: true });
export const email = field('email', 'Email', 'email', false, { nullable: true });
export const address = field('address', 'Address', 'notes', false, { nullable: true });
export const zone = field('timezone', 'Time zone', 'text', true, {
  defaultValue: 'Asia/Kolkata',
  hint: 'IANA zone, e.g. Asia/Kolkata',
});
export const hours = group('operating_hours', 'Operating hours', [
  field('opening_time', 'Opens', 'time'),
  field('closing_time', 'Closes', 'time'),
]);
const shared = [
  name,
  phone,
  email,
  address,
  field('city', 'City'),
  field('state', 'State'),
  field('pincode', 'PIN code'),
  field('registration_number', 'Registration number'),
  zone,
  hours,
];
const business = [
  ...shared,
  field('legal_name', 'Legal name'),
  field('gstin', 'GSTIN'),
  field('drug_licence_number', 'Drug licence number', 'text', false, {
    when: (d) => d.business_type !== 'HOSPITAL',
  }),
];
const newBusiness = [
  select('business_type', 'Business type', ['HOSPITAL', 'MEDICAL'], true),
  field('code', 'Business code', 'text', false, { min: 2 }),
  ...business,
  field('hospital_type', 'Hospital type', 'text', false, {
    when: (d) => d.business_type === 'HOSPITAL',
  }),
  field('default_consultation_fee_paise', 'Consultation fee', 'money', false, {
    when: (d) => d.business_type === 'HOSPITAL',
  }),
  field('initial_branch_name', 'First branch name'),
  field('initial_branch_code', 'First branch code'),
];
function Activation({ row, path }: { row: Row; path: string }) {
  return (
    <Edit
      label={row.is_active ? 'Deactivate' : 'Reactivate'}
      path={path + '/status'}
      method="patch"
      danger={row.is_active}
      compact
      kind="quiet"
      note={
        row.name +
        (row.business_type ? ' and every branch' : '') +
        (row.is_active
          ? ' will stop accepting new operations. Historical records will remain available.'
          : ' will accept new operations again.')
      }
      body={() => ({ is_active: !row.is_active })}
    />
  );
}
export function Businesses() {
  const all = useResource<Row[]>('/owner/businesses'),
    ctx = useResource('/owner/businesses/active');
  const { c } = useSpace();
  const [filter, set] = useState('All');
  const rows = (all.data || []).filter(
    (r) => filter === 'All' || filter.toUpperCase() === r.business_type,
  );
  const selected = all.data?.find((r) => r.id === ctx.data?.active_business_id);
  const branch = selected?.branches?.find((r: Row) => r.id === ctx.data?.active_branch_id);
  return (
    <Page
      title="Businesses & branches"
      subtitle="Choose a default location for owner views. The signed-in POS clinic stays the same."
      actions={
        <Edit
          label="Add business"
          icon={Plus}
          kind="solid"
          path="/owner/businesses"
          fields={newBusiness}
        />
      }
    >
      <Status query={all}>
        <Status query={ctx}>
          <Panel>
            <Line>
              <Building2 size={21} color={c.primary} />
              <Col style={grow}>
                <T muted size={12}>
                  DEFAULT LOCATION
                </T>
                <T bold>
                  {[selected?.name, branch?.name].filter(Boolean).join(' · ') || 'All businesses'}
                </T>
              </Col>
            </Line>
          </Panel>
          <Tabs items={['All', 'Hospital', 'Medical']} value={filter} onChange={set} />
          <Reveal>
            <Records
              rows={rows}
              columns={[
                'name',
                'business_type|Type',
                'city',
                ['Branches', (r) => r.branches?.length ?? 0],
                'status',
              ]}
              action="Manage"
              title={(r) => r.name}
              empty="No businesses here. Add a business to create its first branch."
              details={(r) => (
                <ManageBusiness row={r} selected={selected?.id === r.id ? branch?.id : undefined} />
              )}
            />
          </Reveal>
        </Status>
      </Status>
    </Page>
  );
}
function ManageBusiness({ row, selected }: { row: Row; selected?: string }) {
  const path = '/owner/businesses/' + row.id;
  return (
    <>
      <Facts
        row={row}
        keys={[
          'business_type',
          'code',
          'status',
          'legal_name',
          'phone',
          'email',
          'address',
          'timezone',
          'operating_hours',
        ]}
      />
      <Line>
        <Edit label="Edit business" path={path} method="put" initial={row} fields={business} />
        <Edit
          label="Add branch"
          icon={Plus}
          kind="solid"
          disabled={!row.is_active}
          path="/owner/branches"
          initial={{ timezone: row.timezone }}
          fields={[
            field('branch_code', 'Branch code'),
            ...shared,
            toggle('is_headquarters', 'Headquarters'),
          ]}
          body={(v) => ({ ...v, business_id: row.id })}
        />
        <Activation row={row} path={path} />
      </Line>
      <T bold>Branches</T>
      <Records
        rows={row.branches}
        columns={['name', 'branch_code', 'status']}
        title={(r) => r.name}
        action="Manage"
        details={(r) => (
          <>
            <Facts
              row={r}
              keys={['is_headquarters', 'timezone', 'phone', 'email', 'address', 'operating_hours']}
            />
            <Line>
              <Edit
                label="Edit branch"
                initial={r}
                path={'/owner/branches/' + r.id}
                method="put"
                fields={shared}
              />
              <Activation row={r} path={'/owner/branches/' + r.id} />
            </Line>
          </>
        )}
        inline={(r) =>
          r.id === selected ? (
            <Badge tone="success">Selected</Badge>
          ) : (
            <Edit
              compact
              label="Select"
              disabled={!row.is_active || !r.is_active}
              path={path + '/select'}
              note={'Use ' + row.name + ' · ' + r.name + ' as your default location?'}
              body={() => ({ branch_id: r.id })}
            />
          )
        }
      />
    </>
  );
}

const preferences = [
  group('attendance_policy', 'Attendance', [
    numbers('late_grace_minutes', 'Late grace (minutes)', 0, 180),
    numbers('early_departure_grace_minutes', 'Early departure grace (minutes)', 0, 180),
  ]),
  group('shift_policy', 'Shifts', [toggle('allow_overnight', 'Allow overnight shifts')]),
  group('leave_policy', 'Leave', [toggle('allow_half_day', 'Allow half days')]),
  group('payroll_policy', 'Payroll', [
    toggle('auto_recover_advances', 'Recover advances automatically'),
    numbers('max_advance_recovery_pct', 'Recovery limit (%)', 1, 100),
  ]),
  group('overtime_policy', 'Overtime', [toggle('require_owner_approval', 'Require owner approval')]),
  multi('payment_methods', 'Payment methods', modes),
  group('notification_preferences', 'Notifications', [toggle('in_app', 'Internal alerts')]),
  group('security_settings', 'Security', [
    toggle('revoke_sessions_on_deactivation', 'Revoke sessions on deactivation'),
  ]),
];
export function Settings() {
  const query = useResource('/owner/settings'),
    p = query.data?.owner_profile,
    org = query.data?.organization,
    s = query.data?.settings;
  const subs = useResource('/owner/settings/subscriptions');
  return (
    <Page title="Owner settings" subtitle="Personal details, organization and workplace policies">
      <Status query={query}>
        {p && s && (
          <>
            <Split>
              <Section
                title="Owner profile"
                action={
                  <Edit
                    label="Edit profile"
                    method="put"
                    path="/owner/settings/profile"
                    initial={{
                      owner_display_name: p.display_name,
                      owner_email: p.email,
                      owner_phone: p.phone,
                      owner_avatar_url: p.avatar_url,
                    }}
                    fields={[
                      field('owner_display_name', 'Display name', 'text', true),
                      { ...phone, key: 'owner_phone' },
                      { ...email, key: 'owner_email' },
                      field('owner_avatar_url', 'Avatar URL'),
                    ]}
                  />
                }
              >
                <Facts row={p} keys={['display_name', 'email', 'phone']} />
              </Section>
              <Section
                title="Organization"
                action={
                  <Edit
                    label="Edit organization"
                    path="/owner/settings"
                    method="put"
                    initial={{ ...org, ...s }}
                    fields={[
                      field('display_name', 'Display name'),
                      field('legal_name', 'Legal name'),
                      field('gstin', 'GSTIN'),
                      field('pan', 'PAN'),
                      { ...address, key: 'registered_address', label: 'Registered address' },
                      { ...address, key: 'billing_address', label: 'Billing address' },
                      { ...zone, key: 'default_timezone' },
                      field('financial_year_start', 'Financial year start (MM-DD'),
                    ]}
                  />
                }
              >
                <Facts
                  row={{ ...org, ...s }}
                  keys={[
                    'display_name',
                    'legal_name',
                    'gstin',
                    'pan',
                    'registered_address',
                    'billing_address',
                    'default_timezone',
                    'financial_year_start',
                  ]}
                />
              </Section>
            </Split>
            <Section
              title="Policies & preferences"
              action={
                <Edit
                  label="Edit policies"
                  method="put"
                  path="/owner/settings"
                  fields={preferences}
                  initial={s}
                />
              }
            >
              <Facts row={s} keys={preferences.map((f) => f.key)} />
            </Section>
          </>
        )}
      </Status>
      <Section title="Subscriptions">
        <Status query={subs}>
          <Records
            columns={['clinic_name', 'plan_name', 'status', 'expires_at']}
            rows={subs.data?.subscriptions}
          />
          <Records
            columns={['name', 'business_type', 'plan', 'trial_ends_at']}
            rows={subs.data?.clinics}
          />
        </Status>
      </Section>
    </Page>
  );
}
