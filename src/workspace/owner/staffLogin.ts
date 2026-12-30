import type { Row } from '../data';
import { field, multi, select, toggle } from './model';

export const loginDetails = ['password', 'confirm_password', 'user_id', 'owner_access'];

export function additionalRoles(roles: string[], primary: string) {
  const options = roles.filter((role) => role !== primary);
  return {
    ...multi('additional_roles', 'Additional roles', options),
    when: () => !!primary && options.length > 0,
    collapsible: true,
  };
}

function checkPassword(password?: string, confirmation?: string) {
  if (!password?.trim()) throw Error('Enter a password that contains more than spaces.');
  if (password !== confirmation) throw Error('Passwords do not match.');
}

// The legacy API accepts employee writes but discards credentials. It also lacks
// /auth/access, which staff need in order to open their workplace after sign-in.
export async function saveStaffChange(
  access: Row | undefined,
  data: Row,
  send: (body: Row) => Promise<Row>,
) {
  const creating = data.invite_auth_user !== undefined;
  const credentials = data.password !== undefined || data.login_email !== undefined;
  if ((creating || credentials) && !Array.isArray(access?.workplaces)) {
    throw Error('Cannot verify staff login support. Check your connection and API version. Nothing was saved.');
  }
  const result = await send(data);
  const confirmed = result.login_created === true || (!creating && result.login_updated === true);
  if (credentials && (!result.user_id || !confirmed || result.login_setup_required)) {
    throw Error('Staff details saved, but the server did not confirm the login. Check Employees before retrying.');
  }
  return result;
}

export function staffLoginFields(draft: Row, inviteIfEmailProvided = false) {
  const creating = draft.login_method === 'password';
  const inviting = (draft.login_method ?? 'invite') === 'invite';
  return [
    select(
      'login_method',
      'Login method',
      [
        { value: 'invite', label: inviteIfEmailProvided ? 'Invite if email provided' : 'Invite by email' },
        { value: 'password', label: 'Create login with password' },
        { value: 'owner', label: 'Use my owner account' },
        { value: 'link', label: 'Link existing account' },
        { value: 'none', label: 'No login' },
      ],
      true,
      {
        defaultValue: 'invite',
        clear: loginDetails,
        hint:
          draft.login_method === 'owner'
            ? 'Use your current login for these staff roles. You keep Owner access.'
            : undefined,
      },
    ),
    field(
      'email',
      creating ? 'Login email' : 'Email',
      'email',
      creating || (inviting && (!inviteIfEmailProvided || !!draft.owner_access)),
      {
        when: (r) => r.login_method !== 'owner',
        hint: creating ? 'Use the staff member’s own email. No invitation will be sent.' : undefined,
      },
    ),
    field('password', 'Password', 'password', true, {
      when: () => creating,
      min: 8,
      max: 128,
      hint: 'Use 8–128 characters. Share the password securely.',
    }),
    field('confirm_password', 'Confirm password', 'password', true, { when: () => creating }),
    field('user_id', 'Existing user ID', 'text', true, {
      when: (r) => r.login_method === 'link',
      hint: 'Choose an account in this organization.',
    }),
    {
      ...toggle(
        'owner_access',
        draft.login_method === 'link' ? 'Link an existing Owner' : 'Grant Owner access',
      ),
      when: (r: Row) => r.login_method !== 'owner' && r.login_method !== 'none',
      hint:
        draft.login_method === 'link'
          ? 'Only select this for an account that already has Owner access.'
          : 'Owners can manage staff, payroll and settings across all branches.',
    },
  ];
}

export function staffLoginBody(
  { login_method, password, confirm_password, user_id, owner_access, additional_roles, ...staff }: Row,
  ownerId?: string,
) {
  if (staff.employee_id) return staff;
  if (additional_roles?.length) staff.additional_roles = additional_roles;
  if (login_method === 'owner') {
    if (!ownerId) throw Error('Sign in as an owner to link your account.');
    return { ...staff, user_id: ownerId, owner_access: true, invite_auth_user: false };
  }
  if (owner_access && login_method !== 'none') staff.owner_access = true;
  const invite_auth_user = login_method === 'invite' && !!staff.email;
  if (login_method === 'password') {
    checkPassword(password, confirm_password);
    return { ...staff, invite_auth_user: false, password };
  }
  if (login_method === 'link') return { ...staff, invite_auth_user: false, user_id };
  return { ...staff, invite_auth_user };
}

export function editAccessFields(staff: Row, roles: string[], draft: Row, actorId?: string) {
  if (staff.status !== 'ACTIVE' || staff.account_role === 'SUPER_ADMIN') return [];
  const linked = !!staff.user_id && !staff.login_setup_required;
  const owner = staff.account_role === 'OWNER';
  const protectedOwner = owner && (staff.user_id === actorId || staff.created_by === staff.user_id);
  const login = (r: Row) => !owner && !!r.edit_login;
  const newDoctor =
    staff.primary_business_type === 'HOSPITAL' &&
    staff.primary_role !== 'DOCTOR' &&
    !staff.additional_roles?.includes('DOCTOR') &&
    (draft.primary_role === 'DOCTOR' || draft.additional_roles?.includes('DOCTOR'));
  return [
    select('primary_role', 'Primary role', roles, true, {
      hint:
        'Applies at ' +
        (staff.branch_name || staff.business_name || 'the primary workplace') +
        '. Other branches stay unchanged.',
    }),
    additionalRoles(roles, draft.primary_role),
    field('specialization', 'Specialization', 'text', false, { when: () => newDoctor }),
    field('registration_number', 'Registration number', 'text', false, { when: () => newDoctor }),
    field('consultation_fee_paise', 'Consultation fee', 'money', false, { when: () => newDoctor }),
    ...(!owner
      ? [
          {
            ...toggle('edit_login', linked ? 'Change login credentials' : 'Create login with password'),
            clear: ['password', 'confirm_password', ...(!linked ? ['owner_access'] : [])],
          },
        ]
      : []),
    field('login_email', 'Login email', 'email', !linked, {
      when: login,
      hint: linked
        ? 'Change this address to change how the employee signs in.'
        : 'Use the staff member’s own email.',
    }),
    field('password', 'New password', 'password', !linked, {
      when: login,
      min: 8,
      max: 128,
      hint: linked
        ? 'Use 8–128 characters. Leave blank to keep the current password.'
        : 'Use 8–128 characters.',
    }),
    field('confirm_password', 'Confirm new password', 'password', !linked || !!draft.password, {
      when: login,
    }),
    ...(!protectedOwner
      ? [
          {
            ...toggle('owner_access', 'Owner access'),
            when: (r: Row) => linked || login(r),
            hint: 'Owners can manage payroll, staff and settings across all branches.',
          },
        ]
      : []),
  ];
}

export function editStaffBody(staff: Row, data: Row) {
  const {
    edit_login,
    login_email,
    password,
    confirm_password,
    primary_role,
    additional_roles,
    owner_access,
    ...changes
  } = data;
  if (primary_role) {
    const selected = (additional_roles || []).filter((role: string) => role !== primary_role);
    const original = staff.additional_roles || [];
    if (
      primary_role !== staff.primary_role ||
      selected.length !== original.length ||
      selected.some((role: string) => !original.includes(role))
    ) {
      changes.primary_role = primary_role;
      changes.additional_roles = selected;
    }
  }
  if (owner_access !== undefined && owner_access !== (staff.account_role === 'OWNER'))
    changes.owner_access = owner_access;
  if (edit_login && staff.account_role !== 'OWNER') {
    if (login_email && login_email.toLowerCase() !== staff.login_email?.toLowerCase())
      changes.login_email = login_email;
    if (password || confirm_password || !staff.user_id || staff.login_setup_required) {
      checkPassword(password, confirm_password);
      changes.password = password;
    }
  }
  return changes;
}
