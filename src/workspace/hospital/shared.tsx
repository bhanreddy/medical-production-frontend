import {useWork} from '../work/context';
import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { fetch as nativeFetch } from 'expo/fetch';
import { Building2 } from 'lucide-react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, isDay, type Row } from '../data';
import { getApiBaseURL } from '@/api/client';
import { queryClient } from '@/api/queryClient';
import { useAuthStore } from '@/stores/authStore';
import { SecureStorage } from '@/lib/secureStorage';
import { Col, Line, Panel, Status, T, Tabs, Field, grow, useSpace } from '../ui';
import { save } from '../files';

export interface HospitalScopeValue {
  hospitalId: string;
  branchId: string;
  fromDate: string;
  toDate: string;
  doctorId: string;
  hospitals: Row[];
  branches: Row[];
  params: Row;
}

export function todayIso(): string {
  // Hospital services use the same calendar day as the reception backend.
  return new Date(Date.now()+330*60000).toISOString().slice(0, 10);
}

export function useHospitalContext() {
  const userId = useAuthStore((s) => s.user?.id);
  return useQuery({
    queryKey: ['hospital-context', userId],
    enabled: !!userId,
    staleTime: 30_000,
    queryFn: async () => (await api.get('/hospital/reception/context')).data.data,
  });
}

export function useHospitalQuery<T = any>(path: string, params?: Row, enabled = true, refetchInterval?: number) {
  const userId = useAuthStore((s) => s.user?.id);
  return useQuery<T>({
    queryKey: ['hospital', userId, path, params],
    enabled: enabled && !!userId && !!path,
    refetchInterval,
    queryFn: async ({ signal }) => {
      const { data } = await api.get(path, { params, signal });
      return data?.data ?? data;
    },
  });
}

export function useHospitalPaginated(path: string, params?: Row, enabled = true) {
  const userId = useAuthStore((s) => s.user?.id);
  return useQuery({
    queryKey: ['hospital-paged', userId, path, params],
    enabled: enabled && !!userId && !!path,
    queryFn: async ({ signal }) => (await api.get(path, { params, signal })).data,
  });
}

export async function hospitalWrite<T = any>(
  path: string,
  method: 'post' | 'put' | 'patch' | 'delete',
  body?: Row,
): Promise<T> {
  const { data } = await api.request({ url: path, method, data: body });
  void queryClient.invalidateQueries({ queryKey: ['hospital'] });
  void queryClient.invalidateQueries({ queryKey: ['hospital-paged'] });
  return data?.data ?? data;
}

export async function downloadHospitalBinary(path: string, filename: string, mimeType: string, params?: Row) {
  const res = await api.get<ArrayBuffer>(path, { params, responseType: 'arraybuffer', timeout: 60_000 });
  const bytes = new Uint8Array(res.data);
  if (!bytes.byteLength) throw Error('Server returned an empty file.');
  await save(filename, bytes, mimeType);
}

export async function fileToBase64(file: { uri?: string; file?: File }): Promise<string> {
  if (Platform.OS === 'web' && file.file) {
    const buf = await file.file.arrayBuffer();
    let bin = '';
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  const uri = file.uri;
  if (!uri) throw Error('Selected file has no readable URI.');
  const resp = await fetch(uri);
  const buf = await resp.arrayBuffer();
  let bin = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function HospitalScope({
  dates = false,
  doctorFilter = false,
  children,
}: {
  dates?: boolean;
  doctorFilter?: boolean;
  children: (scope: HospitalScopeValue) => React.ReactNode;
}) {
  const { c } = useSpace();
  const ctxQuery = useHospitalContext();
  const {active}=useWork();
  const ctx = ctxQuery.data;
  const [hospitalId, setHospitalId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [fromDate, setFromDate] = useState(() => todayIso());
  const [toDate, setToDate] = useState(() => todayIso());
  const [doctorId, setDoctorId] = useState('');

  useEffect(() => {
    if (!ctx) return;
    if (!hospitalId && ctx.active_hospital_id) setHospitalId(ctx.active_hospital_id);
    if (!branchId && ctx.active_branch_id) setBranchId(ctx.active_branch_id);
  }, [ctx, hospitalId, branchId]);

  const hospitals: Row[] = (ctx?.hospitals || []).filter((r:Row)=>!active||r.id===active.business_id);
  const branches: Row[] = (ctx?.branches || []).filter(
    (b: Row) => (!active||b.id===active.branch_id)&&(!hospitalId || b.business_id === hospitalId),
  );
  const selectedHospital = hospitals.find((h) => h.id === hospitalId) || hospitals[0];
  const selectedBranch = branches.find((b) => b.id === branchId) || branches[0];
  const effHospId = selectedHospital?.id || '';
  const effBranchId = selectedBranch?.id || '';

  const docsQuery = useHospitalQuery<Row[]>(
    '/hospital/doctors',
    effHospId ? { hospital_id: effHospId, branch_id: effBranchId || undefined } : undefined,
    Boolean(doctorFilter && effHospId),
  );

  const params: Row = {
    ...(effHospId ? { hospital_id: effHospId } : {}),
    ...(effBranchId ? { branch_id: effBranchId } : {}),
    ...(dates && isDay(fromDate) && isDay(toDate) ? { from_date: fromDate, to_date: toDate } : {}),
    ...(doctorFilter && doctorId ? { doctor_id: doctorId } : {}),
  };

  return (
    <Status query={ctxQuery}>
      {!hospitals.length ? (
        <Panel>
          <T bold>No active hospital assigned</T>
          <T muted>
            Ask your Owner to create an active Hospital business with a branch and assign your account to it.
          </T>
        </Panel>
      ) : (
        <>
          <Panel>
            <Line style={{ alignItems: 'center' }}>
              <Building2 size={18} color={c.primary} />
              <T bold style={grow}>
                {selectedHospital?.name}
                {selectedBranch ? ` · ${selectedBranch.name}` : ''}
              </T>
              {hospitals.length > 1 && (
                <Tabs
                  items={hospitals.map((h) => h.name)}
                  value={selectedHospital?.name || ''}
                  onChange={(name) => {
                    const match = hospitals.find((h) => h.name === name);
                    if (match) {
                      setHospitalId(match.id);
                      const firstBr = (ctx?.branches || []).find((b: Row) => b.business_id === match.id);
                      setBranchId(firstBr?.id || '');
                    }
                  }}
                />
              )}
              {branches.length > 1 && (
                <Tabs
                  items={branches.map((b) => b.name)}
                  value={selectedBranch?.name || ''}
                  onChange={(name) => {
                    const match = branches.find((b) => b.name === name);
                    if (match) setBranchId(match.id);
                  }}
                />
              )}
            </Line>
            {(dates || doctorFilter) && (
              <Line style={{ alignItems: 'flex-start' }}>
                {dates && (
                  <>
                    <Field label="From date" placeholder="YYYY-MM-DD" value={fromDate} onChange={setFromDate} style={{ minWidth: 155 }} />
                    <Field label="To date" placeholder="YYYY-MM-DD" value={toDate} onChange={setToDate} style={{ minWidth: 155 }} />
                  </>
                )}
                {doctorFilter && (docsQuery.data || []).length > 0 && (
                  <Col style={{ gap: 5, minWidth: 220, flexGrow: 1 }}>
                    <T bold size={12}>
                      Doctor
                    </T>
                    <View style={{ minHeight: 44, justifyContent: 'center' }}>
                      <Tabs
                        items={['All doctors', ...(docsQuery.data || []).map((d) => d.name)]}
                        value={
                          (docsQuery.data || []).find((d) => d.doctor_id === doctorId)?.name || 'All doctors'
                        }
                        onChange={(name) => {
                          if (name === 'All doctors') setDoctorId('');
                          else {
                            const found = (docsQuery.data || []).find((d) => d.name === name);
                            if (found) setDoctorId(found.doctor_id);
                          }
                        }}
                      />
                    </View>
                  </Col>
                )}
              </Line>
            )}
          </Panel>
          {children({
            hospitalId: effHospId,
            branchId: effBranchId,
            fromDate,
            toDate,
            doctorId,
            hospitals,
            branches,
            params,
          })}
        </>
      )}
    </Status>
  );
}

export async function getAuthTokenSafe(): Promise<string | null> {
  return SecureStorage.getAccessToken();
}

export function useQueueEvents(hospitalId: string, branchId: string, enabled = true) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled || !hospitalId || !branchId) return;
    const ctrl = new AbortController();
    let active = true;
    (async () => {
      try {
        const token = await getAuthTokenSafe();
        if (!token || !active) return;
        const fetcher = Platform.OS === 'web' ? fetch : nativeFetch;
        const res = await fetcher(`${getApiBaseURL()}/hospital/queue/events`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'text/event-stream',
            'x-hospital-id': hospitalId,
            'x-branch-id': branchId,
          },
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body?.getReader) return;
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        while (active && !ctrl.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = dec.decode(value, { stream: true });
          if (chunk.includes('QUEUE_') || chunk.includes('VISIT_')) {
            void qc.invalidateQueries({ queryKey: ['hospital'] });
          }
        }
      } catch {
        // Polling fallback handles intermittent streams.
      }
    })();
    return () => {
      active = false;
      ctrl.abort();
    };
  }, [hospitalId, branchId, enabled, qc]);
}
