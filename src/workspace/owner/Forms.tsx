import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Check, ChevronDown, ChevronUp, Plus, Trash2, type LucideIcon } from 'lucide-react-native';
import { randomUUID } from 'expo-crypto';
import { useNetInfo } from '@react-native-community/netinfo';
import { Act, Col, Dialog, Empty, Field, Line, Pager, Problem, Status, T, TimeInput, grow, useSpace } from '../ui';
import { useDelay, useJob, notify, type Row } from '../data';
import { useListPage, write, type Method } from './api';
import { draftFor, payload, type Spec, type Option } from './model';

export function Picker({
  label,
  options,
  value,
  selected,
  onChange,
  onSelectAll,
  empty,
  staff,
  params,
}: {
  label: string;
  options?: Option[];
  value?: string;
  selected?: string[];
  onChange: (s: string) => void;
  onSelectAll?: (next: string[]) => void;
  empty?: string;
  staff?: boolean;
  params?: Row;
}) {
  const { c, theme } = useSpace(),
    [open, set] = useState(false),
    [search, filter] = useState(''),
    [page, turn] = useState(1);
  const [picked, select] = useState<Option>();
  const q = useDelay(search.trim()),
    employees = useListPage('/owner/employees', { ...params, q: q || undefined }, page, !!staff && open);
  const name =
    (selected &&
      options
        ?.filter((o) => selected.includes(o.value))
        .map((o) => o.label)
        .join(', ')) ||
    options?.find((o) => o.value === value)?.label ||
    (picked?.value === value ? picked?.label : undefined);
  const results = staff
    ? (employees.data?.data ?? []).map((r) => ({
        value: r.id,
        label: r.full_name + ' · ' + r.employee_code,
      }))
    : (options || []).filter((o) => o.label.toLowerCase().includes(q.toLowerCase()));
  const pages = staff ? employees.data?.pagination?.totalPages || 1 : Math.ceil(results.length / 15);
  function choose(o: Option) {
    select(o);
    onChange(o.value);
    set(false);
    turn(1);
    filter('');
  }
  const space = theme.spacing;
  const allValues = (options || []).map((o) => o.value);
  const allSelected = Boolean(selected && allValues.length >= 4 && allValues.every((val) => selected.includes(val)));
  const Icon = open ? ChevronUp : ChevronDown;
  return (
    <Col style={{ gap: space.xs }}>
      <T bold size={12}>
        {label}
      </T>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        onPress={() => set(!open)}
        style={({ pressed }) => ({
          borderWidth: 1,
          borderColor: open ? c.primary : c.border,
          borderRadius: theme.radius.input,
          paddingHorizontal: space.md,
          minHeight: 44,
          justifyContent: 'center',
          backgroundColor: pressed ? c.primaryLight : c.surface,
        })}
      >
        <Line style={{ flexWrap: 'nowrap' }}>
          <T size={13} style={grow}>
            {name || empty || (selected ? 'Choose roles' : 'Select')}
          </T>
          <Icon size={16} color={c.text.secondary} />
        </Line>
      </Pressable>
      {open && (
        <Col
          style={{
            gap: space.xs,
            padding: space.sm,
            backgroundColor: c.background,
            borderWidth: 1,
            borderColor: c.border,
            borderRadius: theme.radius.input,
          }}
        >
          {(staff || (options || []).length > 8) && (
            <Field
              label=""
              placeholder={'Search ' + label.toLowerCase()}
              value={search}
              onChange={(v) => {
                filter(v);
                turn(1);
              }}
            />
          )}
          {empty && <Act label={empty} kind="quiet" onPress={() => choose({ value: '', label: empty })} />}
          <Status query={staff ? employees : { error: null, isPending: false, refetch: () => {} }}>
            {!results.length && <Empty text="No matches" />}
            {selected && onSelectAll && allValues.length >= 4 && !q && (
              <Tick
                label="Select all"
                checked={allSelected}
                change={() => onSelectAll(allSelected ? [] : allValues)}
              />
            )}
            {(staff ? results : results.slice((page - 1) * 15, page * 15)).map((o) =>
              selected ? (
                <Tick
                  key={o.value}
                  label={o.label}
                  checked={selected.includes(o.value)}
                  change={() => onChange(o.value)}
                />
              ) : (
                <Act
                  key={o.value}
                  label={o.label}
                  icon={value === o.value ? Check : undefined}
                  kind={value === o.value ? 'soft' : 'quiet'}
                  onPress={() => choose(o)}
                />
              ),
            )}
            {pages > 1 && <Pager page={page} pages={pages} setPage={turn} />}
            {selected && <Act label="Done" onPress={() => set(false)} />}
          </Status>
        </Col>
      )}
    </Col>
  );
}

function EmployeeChecklist({
  label,
  selected,
  params,
  onChange,
}: {
  label: string;
  selected: string[];
  params?: Row;
  onChange: (next: string[]) => void;
}) {
  const { c, theme } = useSpace();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDelay(search.trim());
  const employees = useListPage('/owner/employees', { ...params, q: q || undefined }, page, true);
  const rows = employees.data?.data ?? [];
  const pages = employees.data?.pagination?.totalPages || 1;
  const shownIds = rows.map((r) => String(r.id));
  const allShownChecked = shownIds.length > 0 && shownIds.every((id) => selected.includes(id));

  function toggleOne(id: string) {
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  }
  function toggleShown() {
    if (allShownChecked) {
      onChange(selected.filter((id) => !shownIds.includes(id)));
    } else {
      onChange(Array.from(new Set([...selected, ...shownIds])));
    }
  }

  return (
    <Col style={{ gap: theme.spacing.xs }}>
      <Line style={{ justifyContent: 'space-between' }}>
        <T bold size={12}>
          {label}
        </T>
        <T muted size={12}>
          {selected.length} selected
        </T>
      </Line>
      <Col
        style={{
          gap: theme.spacing.xs,
          padding: theme.spacing.sm,
          backgroundColor: c.background,
          borderWidth: 1,
          borderColor: c.border,
          borderRadius: theme.radius.input,
        }}
      >
        <Field
          label=""
          placeholder="Search employees by name or code"
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
        />
        {(shownIds.length > 0 || selected.length > 0) && (
          <Line style={{ justifyContent: 'space-between' }}>
            {shownIds.length > 0 && (
              <Act
                compact
                kind="quiet"
                label={allShownChecked ? 'Unselect shown' : 'Select all shown'}
                onPress={toggleShown}
              />
            )}
            {selected.length > 0 && (
              <Act compact kind="quiet" label="Clear all" onPress={() => onChange([])} />
            )}
          </Line>
        )}
        <Status query={employees}>
          {!rows.length && <Empty text="No matching employees" />}
          {rows.map((r) => {
            const id = String(r.id);
            const title = r.employee_code ? `${r.full_name} · ${r.employee_code}` : String(r.full_name);
            const sub = [r.primary_role, r.branch_name || r.business_name].filter(Boolean).join(' · ');
            return (
              <Tick
                key={id}
                label={sub ? `${title} (${sub})` : title}
                checked={selected.includes(id)}
                change={() => toggleOne(id)}
              />
            );
          })}
          {pages > 1 && <Pager page={page} pages={pages} setPage={setPage} />}
        </Status>
      </Col>
    </Col>
  );
}

function Tick({ label, checked, change }: { label: string; checked: boolean; change: () => void }) {
  const { c, theme } = useSpace();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      aria-checked={checked}
      accessibilityState={{ checked }}
      onPress={change}
      style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}
    >
      <View
        style={{
          width: 20,
          height: 20,
          borderWidth: 1,
          borderRadius: theme.spacing.xs,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: checked ? c.primary : c.surface,
          borderColor: checked ? c.primary : c.text.secondary,
        }}
      >
        {checked && <Check size={16} color={c.text.inverse} />}
      </View>
      <T style={grow} size={13}>
        {label}
      </T>
    </Pressable>
  );
}

function Inputs({ fields, draft, set }: { fields: Spec[]; draft: Row; set: (r: Row) => void }) {
  const { theme, c, small } = useSpace();
  return (
    <Line style={{ alignItems: 'flex-start', gap: theme.spacing.md }}>
      {fields
        .filter((f) => !f.when || f.when(draft))
        .map((f) => {
          const label =
            f.label + (['money', 'adjustment'].includes(f.kind) ? ' (₹)' : '') + (f.required ? ' *' : '');
          const v = draft[f.key];
          function change(value: unknown) {
            const updated = { ...draft, [f.key]: value };
            if (value !== v)
              f.clear?.forEach((key) => {
                updated[key] = Array.isArray(updated[key])
                  ? []
                  : typeof updated[key] === 'boolean'
                    ? false
                    : '';
              });
            set(updated);
          }
          const full =
            small || (!f.collapsible && ['group', 'lines', 'multi', 'notes', 'employee', 'employees'].includes(f.kind));
          const hints: Record<string, string> = {
            date: 'YYYY-MM-DD',
            time: 'HH:mm',
            datetime: 'YYYY-MM-DD HH:mm',
            money: '0.00',
            adjustment: 'e.g. -250.00',
          };
          return (
            <Col key={f.key} style={{ flexBasis: full ? '100%' : '46%', flexGrow: 1, gap: theme.spacing.xs }}>
              {f.kind === 'toggle' ? (
                <Tick label={label} checked={v} change={() => change(!v)} />
              ) : f.kind === 'multi' && f.collapsible ? (
                <Picker
                  label={label}
                  options={f.options}
                  selected={v || []}
                  onChange={(key) =>
                    change(v?.includes(key) ? v.filter((x: string) => x !== key) : [...(v || []), key])
                  }
                  onSelectAll={change}
                />
              ) : f.kind === 'multi' ? (
                (() => {
                  const selectedList: string[] = Array.isArray(v) ? v : [];
                  const allValues = (f.options || []).map((o) => o.value);
                  const allSelected =
                    allValues.length > 0 && allValues.every((val) => selectedList.includes(val));
                  return (
                    <Col style={{ gap: theme.spacing.xs }}>
                      <Line style={{ justifyContent: 'space-between' }}>
                        <T bold>{label}</T>
                        {allValues.length > 1 && (
                          <T muted size={12}>
                            {selectedList.length}/{allValues.length} selected
                          </T>
                        )}
                      </Line>
                      {allValues.length >= 4 && (
                        <Tick
                          label="Select all"
                          checked={allSelected}
                          change={() => change(allSelected ? [] : allValues)}
                        />
                      )}
                      <Line style={{ gap: theme.spacing.xs }}>
                        {f.options?.map((o) => (
                          <View key={o.value} style={{ flexBasis: small ? '100%' : '48%' }}>
                            <Tick
                              label={o.label}
                              checked={selectedList.includes(o.value)}
                              change={() =>
                                change(
                                  selectedList.includes(o.value)
                                    ? selectedList.filter((x) => x !== o.value)
                                    : [...selectedList, o.value],
                                )
                              }
                            />
                          </View>
                        ))}
                      </Line>
                    </Col>
                  );
                })()
              ) : f.kind === 'group' || f.kind === 'lines' ? (
                <Col style={{ borderTopWidth: 1, paddingTop: theme.spacing.md, borderColor: c.border }}>
                  <T bold>{label}</T>
                  {f.kind === 'group' ? (
                    <Inputs fields={f.fields!} draft={v} set={change} />
                  ) : (
                    <>
                      {v.map((r: Row, i: number) => (
                        <Col key={i}>
                          <Line>
                            <T muted style={grow}>
                              {f.label} {i + 1}
                            </T>
                            <Act
                              compact
                              icon={Trash2}
                              label="Remove"
                              kind="quiet"
                              onPress={() => change(v.filter((_: Row, j: number) => j !== i))}
                            />
                          </Line>
                          <Inputs
                            fields={f.fields!}
                            draft={r}
                            set={(newRow) => change(v.map((old: Row, j: number) => (i === j ? newRow : old)))}
                          />
                        </Col>
                      ))}
                      <Act
                        icon={Plus}
                        kind="outline"
                        label={'Add ' + f.label.toLowerCase()}
                        onPress={() => change([...v, draftFor(f.fields!)])}
                      />
                    </>
                  )}
                </Col>
              ) : f.kind === 'employees' ? (
                <EmployeeChecklist
                  label={label}
                  selected={Array.isArray(v) ? v : []}
                  params={f.params}
                  onChange={change}
                />
              ) : f.kind === 'time' ? (
                <TimeInput label={label} value={String(v ?? '')} onChange={change} />
              ) : f.kind === 'select' || f.kind === 'employee' ? (
                <Picker
                  label={label}
                  options={f.options}
                  value={v}
                  staff={f.kind === 'employee'}
                  params={f.params}
                  empty={f.required ? undefined : 'None'}
                  onChange={change}
                />
              ) : (
                <Field
                  label={label}
                  value={v}
                  onChange={change}
                  placeholder={hints[f.kind]}
                  number={['number', 'decimal', 'money'].includes(f.kind)}
                  multiline={f.kind === 'notes'}
                  autoCorrect={false}
                  {...(f.kind === 'password'
                    ? { revealPassword: true, autoComplete: 'new-password' as const }
                    : {})}
                  {...(f.kind === 'email' ? { keyboardType: 'email-address' as const } : {})}
                />
              )}
              {!!(f.hint || f.kind === 'datetime') && (
                <T size={12} muted>
                  {f.hint || 'Device time · ' + Intl.DateTimeFormat().resolvedOptions().timeZone}
                </T>
              )}
            </Col>
          );
        })}
    </Line>
  );
}

type EditProps = {
  label: string;
  title?: string;
  submit?: string;
  icon?: LucideIcon;
  kind?: 'solid' | 'quiet' | 'outline' | 'danger' | 'soft';
  compact?: boolean;
  path: string;
  method?: Method;
  fields?: Spec[] | ((d: Row) => Spec[]);
  initial?: Row;
  note?: string;
  disabled?: boolean;
  danger?: boolean;
  drawer?: boolean;
  body?: (v: Row) => Row;
  done?: (v: Row) => void;
  message?: (v: Row) => string;
};

export function Edit(props: EditProps) {
  const [open, show] = useState(false);
  return (
    <>
      <Act
        label={props.label}
        icon={props.icon}
        compact={props.compact}
        kind={props.kind || 'outline'}
        disabled={props.disabled}
        onPress={() => show(true)}
      />
      {open && <Editor {...props} close={() => show(false)} />}
    </>
  );
}

function Editor({
  label,
  title,
  submit,
  path,
  method = 'post',
  fields = [],
  initial = {},
  note,
  body,
  done,
  message,
  danger,
  drawer = false,
  close,
}: EditProps & { close: () => void }) {
  const [source] = useState(initial),
    [draft, change] = useState(() =>
      draftFor(typeof fields === 'function' ? fields(initial) : fields, initial),
    );
  const job = useJob(),
    [dirty, mark] = useState(false),
    [discard, ask] = useState(false);
  const [key] = useState(() => (path === '/owner/payroll/payments' ? randomUUID() : undefined));
  const { isConnected } = useNetInfo();
  const specs = typeof fields === 'function' ? fields(draft) : fields;
  function cancel() {
    if (!job.pending) dirty ? ask(!discard) : close();
  }
  function save() {
    void job.run(async () => {
      const data = payload(specs, draft, source);
      const result = await write(path, method, {
        ...(body ? body(data) : data),
        ...(key ? { idempotency_key: key } : {}),
      });
      notify(message ? message(result) : 'Changes saved.');
      done?.(result);
      close();
    });
  }
  const confirm = submit || (specs.length ? 'Save' : label);
  return (
    <Dialog
      title={title || label}
      drawer={drawer}
      close={cancel}
      footer={
        discard ? (
          <>
            <Act label="Discard changes" kind="danger" onPress={close} />
          </>
        ) : (
          <>
            <Act
              label={confirm}
              kind={danger ? 'danger' : 'solid'}
              busy={job.pending}
              disabled={isConnected === false}
              onPress={save}
            />
            {(isConnected === false || !!job.error) && (
              <View style={{ width: '100%' }} accessibilityLiveRegion="polite">
                <Problem
                  error={isConnected === false ? 'Offline. Reconnect to save your changes.' : job.error}
                />
              </View>
            )}
          </>
        )
      }
    >
      {note && <T>{note}</T>}
      {!!specs.length && (
        <T muted size={12}>
          {dirty ? 'Unsaved changes · ' : ''}* Required fields
        </T>
      )}
      <Inputs
        fields={specs}
        draft={draft}
        set={(r) => {
          mark(true);
          ask(false);
          change(r);
          job.clear();
        }}
      />
      {discard && <T bold>Discard your unsaved changes?</T>}
    </Dialog>
  );
}
