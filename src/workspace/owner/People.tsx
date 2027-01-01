import { ApprovalPin } from './ApprovalPin';
import React, { useState } from 'react';
import { Plus } from 'lucide-react-native';
import { useAuthStore } from '@/stores/authStore';
import { Line, Field, Page, Pager, Status, T, Tabs } from '../ui';
import { type Row, useDelay } from '../data';
import { useListPage, useResource } from './api';
import { Edit } from './Forms';
import { Facts, Records, Scope, OptionsFilter, locationFields, type ScopeData } from './Display';
import { address, phone, email } from './Organization';
import { choices, field, group, human, multi, repeated, select, toggle } from './model';
import { saveClinicalCredentials } from './shiftAssignments';
import {
  additionalRoles,
  editAccessFields,
  editStaffBody,
  saveStaffChange,
  staffLoginBody,
  staffLoginFields,
} from './staffLogin';

const employment = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'CONSULTANT', 'INTERN'];
const statuses = ['ACTIVE', 'INACTIVE', 'RESIGNED'];
const fullName = field('full_name', 'Full name', 'text', true, { min: 2 });
export function useStaffSave() {
  const access = useResource('/auth/access');
  return (data: Row, send: (body: Row) => Promise<Row>) =>
    saveStaffChange(access.error ? undefined : access.data, data, send);
}
const employmentDetails = [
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
export function useRoleOptions() {
  const q = useResource('/owner/roles');
  return {
    HOSPITAL: Object.keys(q.data?.HOSPITAL || {}),
    MEDICAL: Object.keys(q.data?.MEDICAL || {}),
  } as Record<string, string[]>;
}
function assignment(businesses: Row[], d: Row, rolesByType: Record<string, string[]>, creating = false) {
  const type = businesses.find((r) => r.id === d.business_id)?.business_type;
  const roles = rolesByType[type] || [];
  return [
    ...locationFields(businesses, d, true),
    select('role', creating ? 'Primary role' : 'Role', roles, true, {
      clear: ['additional_roles'],
      hint: type ? undefined : 'Select a business first.',
    }),
    ...(creating ? [additionalRoles(roles, d.role)] : []),
  ];
}
export function AddEmployee({ businesses, initial = {} }: { businesses: Row[]; initial?: Row }) {
  const rolesByType = useRoleOptions();
  const save = useStaffSave();
  const ownerId = useAuthStore((s) => s.user?.id);
  const doctor = (d: Row) =>
    businesses.find((b) => b.id === d.business_id)?.business_type === 'HOSPITAL' &&
    (d.role === 'DOCTOR' || d.additional_roles?.includes('DOCTOR'));
  return (
    <Edit
      label={initial.role === 'RECEPTIONIST' ? 'Add receptionist' : 'Add employee'}
      drawer
      kind="solid"
      icon={Plus}
      path="/owner/employees"
      initial={initial}
      fields={(d) => [
        ...assignment(businesses, d, rolesByType, true),
        field('employee_code', 'Employee code'),
        fullName,
        phone,
        ...staffLoginFields(d),
        field('specialization', 'Specialization', 'text', false, { when: doctor }),
        field('registration_number', 'Registration number', 'text', false, { when: doctor }),
        field('consultation_fee_paise', 'Consultation fee', 'money', false, { when: doctor }),
        ...employmentDetails,
      ]}
      body={(data) => staffLoginBody(data, ownerId)}
      saveWith={save}
      message={(r) =>
        r.login_created
          ? 'Employee added. Login created.'
          : r.invitation?.sent
            ? 'Employee added. Invitation sent.'
            : r.user_id
              ? 'Employee added. Existing account linked.'
              : 'Employee added without a login.'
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
  const rolesByType = useRoleOptions();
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
          options={choices([...roles, 'OWNER'])}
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
          drawer
          rows={query.data?.data}
          columns={[
            'full_name',
            'employee_code|Code',
            ['Roles', (r) => (r.roles || [r.primary_role]).map(human).join(', ')],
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
  const rolesByType = useRoleOptions();
  const save = useStaffSave();
  const catalogue = useResource('/owner/roles/catalogue');
  const path = '/owner/employees/' + id;
  const [tab, choose] = useState('Profile');
  const user = useAuthStore((s) => s.user?.id);
  const detail = useResource(path),
    r = detail.data;
  const preview = useResource(path + '/access', undefined, tab === 'Access' && r?.status === 'ACTIVE');
  const history = useResource<Row[]>(path + '/history', undefined, tab === 'History');
  return (
    <Status query={detail}>
      {r && (
        <>
          <Tabs items={['Profile', 'Assignments', 'Access', 'History']} value={tab} onChange={choose} />
          {tab === 'Profile' && (
            <>
              {r.login_setup_required && r.status === 'ACTIVE' && (
                <T>Login incomplete. Open Edit employee and choose Create login with password.</T>
              )}
              <Facts
                row={r}
                keys={[
                  'status',
                  'primary_role',
                  'roles|All roles',
                  'employment_type',
                  'business_name',
                  'branch_name',
                  'joining_date',
                  'phone',
                  'email|Contact email',
                  'login_email|Login email',
                  'address',
                  'emergency_contact',
                  'documents',
                ]}
              />
              <Line>
                <Edit
                  label="Edit employee"
                  drawer
                  method="put"
                  kind="solid"
                  path={path}
                  fields={(d) => [
                    fullName,
                    phone,
                    ...editAccessFields(r, rolesByType[r.primary_business_type] || [], d, user),
                    { ...email, label: 'Contact email' },
                    ...employmentDetails,
                  ]}
                  initial={{ ...r, login_email: r.user_id ? r.login_email : r.email }}
                  note={
                    r.status !== 'ACTIVE'
                      ? 'Activate this employee to change roles or login credentials.'
                      : r.account_role === 'OWNER'
                        ? 'Owner credentials are protected. Use password recovery to change your own password.'
                        : undefined
                  }
                  body={(data) => editStaffBody(r, data)}
                  saveWith={save}
                  message={(out) =>
                    out.login_created
                      ? 'Employee updated. Login created.'
                      : out.login_updated
                        ? 'Employee and login updated.'
                        : 'Employee updated.'
                  }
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
                drawer
                rows={r.assignments}
                columns={[
                  'business_name',
                  'branch_name',
                  'role',
                  'effective_from',
                  'is_active',
                  'is_primary',
                  'department',
                ]}
                details={(a) => (
                  <>
                    <Facts row={a} keys={['role', 'grants', 'denials']} />
                    {!!a.is_active && (
                      <Edit
                        label="Edit assignment access"
                        drawer
                        method="put"
                        path={'/owner/assignments/' + a.id}
                        initial={a}
                        disabled={!catalogue.data}
                        fields={[
                          field('department', 'Department'),
                          multi(
                            'grants',
                            'Additional access',
                            catalogue.data?.permissions[a.business_type] || [],
                          ),
                          multi(
                            'denials',
                            'Deny even if granted by another role',
                            catalogue.data?.permissions[a.business_type] || [],
                          ),
                        ]}
                      />
                    )}
                    {!!a.is_active && !a.is_primary && (
                      <Edit
                        label="Revoke assignment"
                        method="put"
                        danger
                        path={'/owner/assignments/' + a.id}
                        body={() => ({ revoke: true })}
                        note={'Revoke ' + a.role + ' at ' + a.branch_name + '?'}
                      />
                    )}
                  </>
                )}
              />
              <Line>
                {['transfer', 'assignments'].map((action) => (
                  <Edit
                    key={action}
                    drawer
                    path={path + '/' + action}
                    label={action === 'transfer' ? 'Transfer' : 'Add assignment'}
                    note={
                      action === 'transfer'
                        ? 'Replace the current assignment for ' + r.full_name + '.'
                        : 'Keep existing assignments for ' + r.full_name + '.'
                    }
                    fields={(d) => [
                      ...assignment(businesses, d, rolesByType),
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
              {r.status === 'ACTIVE' && (
                <Status query={preview}>
                  {r.user_id && preview.data?.workplaces.some((w: Row) => w.permissions.includes('medical.approve')) && (
                    <ApprovalPin user={r.user_id} />
                  )}
                  {preview.data?.workplaces.map((w: Row) => (
                    <React.Fragment key={w.branch_id}>
                      <T bold>
                        {w.name} · {w.branch}
                      </T>
                      <Facts row={w} keys={['roles', 'permissions', 'pending|Awaiting credentials']} />
                    </React.Fragment>
                  ))}
                </Status>
              )}
              <Edit
                label="Submit clinical credential"
                drawer
                path="/owner/credentials"
                saveWith={saveClinicalCredentials}
                fields={[
                  multi('privileges', 'Privileges', catalogue.data?.credentials || [], [], {
                    required: true,
                    allowSelectAll: true,
                  }),
                  field('registration', 'Registration / verification reference', 'text', true),
                  field('expires_on', 'Expiry date', 'date', true),
                ]}
                body={(d) => ({ ...d, employee_id: id })}
                message={(res) =>
                  res?.submitted_count
                    ? `${res.submitted_count} credential${res.submitted_count === 1 ? '' : 's'} submitted.`
                    : 'Credential submitted.'
                }
              />
              <Edit
                label="Custom permissions"
                drawer
                disabled={user === r.user_id}
                path={'/owner/permissions/employees/' + id}
                method="put"
                initial={{ permissions: r.custom_permissions }}
                fields={[
                  multi(
                    'permissions',
                    'Permissions',
                    catalogue.data?.permissions[r.primary_business_type] || [],
                  ),
                ]}
              />
              <Edit
                label="Reset password"
                danger
                disabled={!r.login_email || !r.user_id || r.login_setup_required}
                path={path + '/password-reset'}
                note={'Request a password reset for ' + r.full_name + ' at ' + r.login_email + '?'}
                message={(out) =>
                  out.delivered ? 'Reset delivered.' : 'Reset delivery unconfirmed · ' + out.provider_status
                }
              />
              {(!r.login_email || !r.user_id) && <T muted>Reset requires a linked account and email.</T>}
            </>
          )}
          {tab === 'History' && (
            <Status query={history}>
              <Records
                drawer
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
  const [tab, set] = useState('Medical POS');
  const scope = tab === 'Medical POS' ? 'MEDICAL' : tab.toUpperCase();
  const q = useResource('/owner/roles');
  const catalogue = useResource('/owner/roles/catalogue');
  const options = catalogue.data?.permissions[scope] || [];
  const roles = q.data?.[scope] || {};
  const roleNames = Object.keys(roles);
  const create = (r?: Row) => (
    <Edit
      key={scope}
      drawer
      label={r ? 'Clone role' : 'Create role'}
      path="/owner/roles"
      disabled={!catalogue.data || !q.data}
      note={tab + ' access applies only at assigned branches. Unchecked actions stay disabled.'}
      message={() => 'Role created. Assign it under Employees.'}
      kind={r ? 'outline' : 'solid'}
      initial={{ permissions: r?.permissions.filter((k: string) => options.includes(k)) || [] }}
      fields={[
        field('name', 'Role name', 'text', true, { min: 2, max: 50 }),
        multi('permissions', 'Allowed actions', options),
      ]}
      body={(d) => ({ ...d, scope })}
    />
  );
  return (
    <Page
      title="Roles & permissions"
      subtitle="Choose a role here, then assign it to a branch under Employees."
    >
      <Line style={{ justifyContent: 'space-between' }}>
        <Tabs items={['Medical POS', 'Hospital', 'Owner']} value={tab} onChange={set} />
        {scope !== 'OWNER' && create()}
      </Line>
      {scope === 'OWNER' ? (
        <T muted>
          Owners manage the organization. Add staff roles to the same login to work at an assigned branch.
        </T>
      ) : (
        <Status query={catalogue} />
      )}
      <Status query={q}>
        <Records
          key={scope}
          drawer
          rows={roleNames.map((role) => ({ id: role, role, permissions: [], ...roles[role] }))}
          columns={[
            ['Role', (r) => human(r.role)],
            ['Permissions', (r) => r.permissions.length],
            [
              'Source',
              (r) =>
                catalogue.data?.custom.some((a: Row) => a.business_scope === scope && a.code === r.role)
                  ? 'Custom role'
                  : r.customized
                    ? 'Edited template'
                    : 'Built-in',
            ],
          ]}
          action="Review"
          title={(r) => human(r.role) + ' · ' + tab}
          details={(r) => (
            <>
              <Facts row={r} keys={['permissions']} />
              {r.role === 'OWNER' && (
                <T muted>Prescribing and unrestricted clinical records are excluded from owner access.</T>
              )}
              {scope !== 'OWNER' && create(r)}
              {catalogue.data?.custom.some((a: Row) => a.business_scope === scope && a.code === r.role) && (
                <Edit
                  danger
                  label="Archive role"
                  note={'Archive ' + r.role + '?'}
                  path={'/owner/roles/' + scope + '/' + r.role + '/archive'}
                />
              )}
              {scope !== 'OWNER' && r.role !== 'CLINICAL_LEAD' && (
                <Edit
                  disabled={!catalogue.data}
                  drawer
                  label="Edit permissions"
                  path={'/owner/roles/' + scope + '/' + r.role}
                  initial={r}
                  method="put"
                  kind="solid"
                  note={'This change applies to every ' + r.role + ' in ' + scope + '.'}
                  fields={[multi('permissions', 'Allowed actions', options)]}
                />
              )}
            </>
          )}
        />
      </Status>
    </Page>
  );
}
