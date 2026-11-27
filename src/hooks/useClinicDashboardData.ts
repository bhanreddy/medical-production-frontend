import { useQuery } from '@tanstack/react-query';
import { METRICS_CONFIG } from '../config/appContent';
import api from '../lib/api';
import { fetchAllPages } from '../lib/fetchAllPages';

type RevenueSale = {
    final_amount?: number | string | null;
    net_amount?: number | string | null;
    is_return?: boolean;
};

export type DailyRevenue = { revenue: number; bills: number };

export function useClinicDashboardData() {
    return useQuery({
        queryKey: ['clinic-dashboard'],
        queryFn: async () => {
            const { data } = await api.get('/reports/dashboard');
            return data?.data ?? data;
        },
        staleTime: 15_000,
        refetchInterval: METRICS_CONFIG.pollIntervalMs,
    });
}

export function useClinicRevenueHistory(date: string) {
    return useQuery({
        queryKey: ['clinic-revenue-history', date],
        enabled: Boolean(date),
        staleTime: 60_000,
        queryFn: async ({ signal }) => {
            const sales = await fetchAllPages<RevenueSale>('/sales', {
                from: new Date(`${date}T00:00:00`).toISOString(),
                to: new Date(`${date}T23:59:59.999`).toISOString(),
            }, signal);

            return sales.reduce<DailyRevenue>((totals, sale) => {
                const amount = Number(sale.final_amount ?? sale.net_amount ?? 0);
                totals.revenue += sale.is_return ? -Math.abs(amount) : amount;
                if (!sale.is_return) totals.bills++;
                return totals;
            }, { revenue: 0, bills: 0 });
        },
    });
}
