import api from './api';

/** Used for complete report exports; fail explicitly rather than silently truncate. */
export async function fetchAllPages<T>(
  path: string,
  params: Record<string, string> = {},
  signal?: AbortSignal,
): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; page <= 100; page++) {
    const { data } = await api.get(path, { params: { ...params, page, limit: 100 }, signal });
    rows.push(...(data.data || []));
    const pagination = data.pagination;
    if (!pagination || page >= pagination.totalPages || rows.length >= (pagination.total ?? Infinity)) {
      return rows;
    }
  }
  throw new Error('This report is too large. Choose a shorter date range.');
}
