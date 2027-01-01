import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/authStore';
import { useView } from '../session';
import { api, type Row } from '../data';
import { queryClient } from '@/api/queryClient';
import { save } from '../files';

type Envelope<T> = { data: T; pagination?: { totalPages: number; total: number } };
export function useResource<T = Row>(path: string, params?: Row, enabled = true, poll?: number) {
  const user = useAuthStore((s) => s.user?.id),
    view = useView((s) => s.id);
  return useQuery({
    queryKey: ['workforce', user, view, path, params],
    enabled: enabled && !!user && !!path,
    staleTime: 45000,
    refetchInterval: poll,
    queryFn: async ({ signal }) => {
      const { data } = await api.get<Envelope<T>>(path, { params, signal });
      if (!data || !Object.prototype.hasOwnProperty.call(data, 'data'))
        throw Error('Unexpected response. Check the server version.');
      return data;
    },
    select: (response) => response.data,
  });
}
export function useListPage(path: string, params: Row, page: number, enabled = true) {
  const user = useAuthStore((s) => s.user?.id),
    view = useView((s) => s.id);
  return useQuery({
    queryKey: ['workforce', user, view, path, params, page],
    enabled: enabled && !!user,
    queryFn: async ({ signal }) =>
      (await api.get<Envelope<Row[]>>(path, { params: { ...params, page, limit: 15 }, signal })).data,
  });
}
export type Method = 'post' | 'put' | 'patch' | 'delete';
export async function write(path: string, method: Method, body: Row) {
  const { data } = await api.request<Envelope<Row>>({ url: path, method, data: body });
  if (!data || !Object.prototype.hasOwnProperty.call(data, 'data'))
    throw Error('Server response missing. Refresh before retrying.');
  // The write has committed. A slow background refresh must not invite a second submit.
  void queryClient.invalidateQueries({ queryKey: ['workforce'] });
  if (path.startsWith('/owner/hospitals') || path.startsWith('/owner/employees')) {
    void queryClient.invalidateQueries({ queryKey: ['hospital'] });
    void queryClient.invalidateQueries({ queryKey: ['hospital-paged'] });
  }
  return data.data;
}
const mime = {
  json: 'application/json',
  pdf: 'application/pdf',
  csv: 'text/csv',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
export async function download(path: string, filename: string, format: keyof typeof mime, params?: Row) {
  const { data } = await api.get<ArrayBuffer>(path, {
    params,
    responseType: 'arraybuffer',
    timeout: 60000,
  });
  if (!data?.byteLength) throw Error('The server returned an empty file.');
  await save(
    filename.replace(/[^a-zA-Z0-9_-]/g, '-') + '.' + format,
    new Uint8Array(data),
    mime[format],
  );
}
