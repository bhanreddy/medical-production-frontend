import React, { useState } from 'react';
import { Plus } from 'lucide-react-native';
import { useAuthStore } from '@/stores/authStore';
import { Line, Field, Page, Pager, Status, T, Tabs } from '../ui';
import { type Row, useDelay } from '../data';
import { useListPage, useResource } from './api';
import { Edit } from './Forms';
import { Facts, Records, Scope, OptionsFilter, locationFields, type ScopeData } from './Display';
import { address, phone, email } from './Organization';
import {
  availablePermissions,
  choices,
  field,
  group,
  multi,
  repeated,
  rolesByType,
  select,
  toggle,
} from './model';

const employment = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'CONSULTANT', 'INTERN'];
const statuses = ['ACTIVE', 'INACTIVE', 'RESIGNED'];
const identity = [
  field('full_name', 'Full name', 'text', true, { min: 2 }),
  phone,
  email,
  field('joining_date', 'Joining date', 'date'),
  select('employment_type', 'Employment type', employment),
  address,
  field('profile_photo_url', 'Profile photo URL', 'text', false, { nullable: true }),
  group('emergency_contact', 'Emergency contact', [
    field('name', 'Name'),
    phone,
    field('relationship', 'Relationship'),
  ]),
  repeated('documents', 'Document', [
    field('title', 'Title', 'text', true),
    field('type', 'Type', 'text', true),
    field('url', 'Document URL', 'text', true),
  ]),
];
function assignment(businesses: Row[], d: Row) {
  const type = businesses.find((r) => r.id === d.business_id)?.business_type;
  return [
    ...locationFields(businesses, d, true),
    select('role', 'Role', rolesByType[type] || [], true, {
      hint: type ? undefined : 'Select a business first.',
    }),
  ];
}
export function AddEmployee({ businesses, initial = {} }: { businesses: Row[]; initial?: Row }) {
  return (
    <Edit
      label={initial.role === 'RECEPTIONIST' ? 'Add receptionist' : 'Add employee'}
      kind="solid"
      icon={Plus}
      path="/owner/employees"
      initial={initial}
      fields={(d) => [
        ...assignment(businesses, d),
        field('employee_code', 'Employee code'),
        toggle('invite_auth_user', 'Invite by email'),
        field('user_id', 'Existing user ID', 'text', false, { when: (r) => !r.invite_auth_user }),
        ...identity,
        field('specialization', 'Specialization', 'text', false, { when: (r) => r.role === 'DOCTOR' }),
        field('registration_number', 'Registration number', 'text', false, {
          when: (r) => r.role === 'DOCTOR',
        }),
        field('consultation_fee_paise', 'Consultation fee', 'money', false, {
          when: (r) => r.role === 'DOCTOR',
        }),
      ]}
      body={(d) => {
        if (d.invite_auth_user && !d.email) throw Error('Enter an email to send the invitation.');
        return d;
      }}
      message={(r) =>
        'Employee added.' +
        (r.invitation?.sent
          ? ' Invitation sent.'
          : r.invitation?.provider_status && r.invitation.provider_status !== 'NOT_REQUESTED'
            ? ' ' + r.invitation.provider_status
            : '')
      }
    />
  );
}
export function Employees() {
  return (
    <Page title="Employees" subtitle="Staff directory, assignments and access">
      <Scope>{(s) => <Directory {...s} />}</Scope>
    </Page>
  );
}
function Directory({ businesses, location, business }: ScopeData) {
  const [status, filter] = useState(''),
    [role, setRole] = useState(''),
    [search, set] = useState(''),
    [page, turn] = useState(1);
  const q = useDelay(search.trim());
  const query = useListPage(
    '/owner/employees',
    { ...location, q: q || undefined, status: status || undefined, role: role || undefined },
    page,
  );
  const roles = business
    ? rolesByType[business.business_type]
    : Array.from(new Set(Object.values(rolesByType).flat()));
  return (
    <>
      <Line style={{ alignItems: 'flex-start' }}>
        <Field
          label="Find an employee"
          placeholder="Name, phone or code"
          value={search}
          onChange={(v) => {
            set(v);
            turn(1);
          }}
          style={{ flexGrow: 1, flexBasis: 200 }}
        />
        <OptionsFilter
          label="Status"
          options={choices(statuses)}
          value={status}
          change={(v) => {
            filter(v);
            turn(1);
          }}
        />
        <OptionsFilter
          label="Role"
          options={choices(roles)}
          value={role}
          change={(v) => {
            setRole(v);
            turn(1);
          }}
        />
      </Line>
      <Line style={{ justifyContent: 'space-between' }}>
        <T bold>{query.data?.pagination?.total ?? '—'} employees</T>
        <AddEmployee businesses={businesses} initial={location} />
      </Line>
      <Status query={query}>
        <Records
          rows={query.data?.data}
          columns={[
            'full_name',
            'employee_code|Code',
            'primary_role|Role',
            'business_name|Business',
            'branch_name|Branch',
            'status',
          ]}
          empty="No matching employees"
          title={(r) => r.full_name + ' · ' + r.employee_code}
          details={(r) => <StaffDetail id={r.id} businesses={businesses} />}
        />
        {(query.data?.pagination?.totalPages || 0) > 1 && (
          <Pager page={page} pages={query.data!.pagination!.totalPages} setPage={turn} />
        )}
      </Status>
    </>
  );
}
export function StaffDetail({ id, businesses }: { id: string; businesses: Row[] }) {
  const path = '/owner/employees/' + id;
  const [tab, choose] = useState('Profile');
  const user = useAuthStore((s) => s.user?.id);
  const detail = useResource(path),
    r = detail.data;
  const history = useResource<Row[]>(path + '/history', undefined, tab === 'History');
  return (
    <Status query={detail}>
      {r && (
        <>
          <Tabs items={['Profile', 'Assignments', 'Access', 'History']} value={tab} onChange={choose} />
          {tab === 'Profile' && (
            <>
              <Facts
                row={r}
                keys={[
                  'status',
                  'primary_role',
                  'employment_type',
                  'business_name',
                  'branch_name',
                  'joining_date',
                  'phone',
                  'email',
                  'address',
                  'emergency_contact',
                  'documents',
                ]}
              />
              <Line>
                <Edit
                  label="Edit employee"
                  method="put"
                  kind="solid"
                  path={path}
                  fields={[
                    ...identity,
                    select(
                      'primary_role',
                      'Primary role',
                      rolesByType[r.primary_business_type] || [],
                      true,
                    ),
                  ]}
                  initial={r}
                />
                <Edit
                  label="Change status"
                  path={path + '/status'}
                  method="patch"
                  danger
                  note={'Changing ' + r.full_name + ' to inactive or resigned blocks employee access.'}
                  fields={[
                    select(
                      'status',
                      'New status',
                      statuses.filter((s) => s !== r.status),
                      true,
                    ),
                    field('reason', 'Reason', 'notes'),
                  ]}
                />
              </Line>
            </>
          )}
          {tab === 'Assignments' && (
            <>
              <Records
                rows={r.assignments}
                columns={[
                  'business_name',
                  'branch_name',
                  'role',
                  'effective_from',
                  'is_active',
                  'is_primary',
                ]}
              />
              <Line>
                {['transfer', 'assignments'].map((action) => (
                  <Edit
                    key={action}
                    path={path + '/' + action}
                    label={action === 'transfer' ? 'Transfer' : 'Add assignment'}
                    note={
                      action === 'transfer'
                        ? 'Replace the current assignment for ' + r.full_name + '.'
                        : 'Keep existing assignments for ' + r.full_name + '.'
                    }
                    fields={(d) => [
                      ...assignment(businesses, d),
                      field('effective_from', 'Effective from', 'date'),
                      field('reason', 'Reason'),
                      ...(action === 'transfer' ? [] : [toggle('is_primary', 'Set as primary')]),
                    ]}
                  />
                ))}
              </Line>
            </>
          )}
          {tab === 'Access' && (
            <>
              <Facts row={r} keys={['email', 'primary_role', 'custom_permissions']} />
              <Edit
                label="Custom permissions"
                disabled={user === r.user_id}
                path={'/owner/permissions/employees/' + id}
                method="put"
                initial={{ permissions: r.custom_permissions }}
                fields={[multi('permissions', 'Permissions', availablePermissions(r.primary_role))]}
              />
              <Edit
                label="Reset password"
                danger
                disabled={!r.email || !r.user_id}
                path={path + '/password-reset'}
                note={
                  'Revoke sessions for ' +
                  r.full_name +
                  ' and request a password reset for ' +
                  r.email +
                  '?'
                }
                message={(out) =>
                  out.delivered
                    ? 'Reset delivered.'
                    : 'Reset delivery unconfirmed · ' + out.provider_status
                }
              />
              {(!r.email || !r.user_id) && <T muted>Reset requires a linked account and email.</T>}
            </>
          )}
          {tab === 'History' && (
            <Status query={history}>
              <Records
                rows={history.data}
                columns={['event_type', 'summary', 'created_at']}
                details={(h) => <Facts row={h} keys={['actor_user_id', 'old_value', 'new_value']} />}
              />
            </Status>
          )}
        </>
      )}
    </Status>
  );
}

export function Roles() {
  const [scope, set] = useState('HOSPITAL');
  const q = useResource('/owner/roles');
  const roles = q.data?.[scope] || {};
  const roleNames = Array.from(new Set([...Object.keys(roles), ...(rolesByType[scope] || [])]));
  return (
    <Page title="Roles & permissions" subtitle="Select a business type to review access by role.">
      <Tabs items={['OWNER', 'HOSPITAL', 'MEDICAL']} value={scope} onChange={set} />
      <Status query={q}>
        <Records
          rows={roleNames.map((role) => ({ id: role, role, permissions: [], ...roles[role] }))}
          columns={[
            'role',
            ['Permissions', (r) => r.permissions.length],
            [
              'Source',
              (r) => (r.customized ? 'Customized' : roles[r.role] ? 'Default' : 'Unconfigured'),
            ],
          ]}
          action="Review"
          title={(r) => r.role + ' · ' + scope}
          details={(r) => (
            <>
              <Facts row={r} keys={['permissions']} />
              {r.role === 'OWNER' && (
                <T muted>
                  Prescribing and unrestricted clinical records are excluded from owner access.
                </T>
              )}
              <Edit
                label="Edit permissions"
                path={'/owner/roles/' + scope + '/' + r.role}
                initial={r}
                method="put"
                kind="solid"
                note={'This change applies to every ' + r.role + ' in ' + scope + '.'}
                fields={[multi('permissions', 'Allowed actions', availablePermissions(r.role))]}
              />
            </>
          )}
        />
      </Status>
    </Page>
  );
}
