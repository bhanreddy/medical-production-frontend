import { useEffect, useState } from 'react';
import {
  Bookmark,
  Layers,
  MapPin,
  Package,
  RefreshCw,
  Stethoscope,
  Truck,
  Users,
  Warehouse,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/api';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import '../../styles/reorder-shortbook.css';

type ReorderRecommendation = {
  medicineId: string;
  medicineName: string;
  reason?: string;
  availableStock: number;
  avgDailyDemand: number;
  daysOfCover: number;
  reorderPoint: number;
  calculatedDeficit: number;
  packSize: number;
  recommendedQuantity: number;
  recommendedType: string;
  warehouseAvailableUnits?: number;
  minimumOrderQuantity?: number;
};

type ShortbookItem = {
  medicineId: string;
  medicineName: string;
  genericName?: string;
  totalQuantityNeeded: number;
  requestCount: number;
  customerRequestCount: number;
  prescriptionShortageCount: number;
  sources?: string[];
  preferredSupplierName?: string;
  firstRequestedAt?: string;
  lastRequestedAt?: string;
};

const WAREHOUSE_CANDIDATE = 'WAREHOUSE_REPLENISHMENT_CANDIDATE';

export const ReorderShortbookPage = () => {
  const [activeTab, setActiveTab] = useState<'REORDER' | 'SHORTBOOK'>('REORDER');
  const [loading, setLoading] = useState(true);
  const [reorders, setReorders] = useState<ReorderRecommendation[]>([]);
  const [shortbookItems, setShortbookItems] = useState<ShortbookItem[]>([]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [reRes, sbRes] = await Promise.all([
        api.get<{ data: ReorderRecommendation[] }>('/inventory/reorder-recommendations'),
        api.get<{ data: ShortbookItem[] }>('/shortbook/consolidated'),
      ]);
      setReorders(reRes.data?.data || []);
      setShortbookItems(sbRes.data?.data || []);
    } catch {
      toast.error('Failed to load replenishment intelligence');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const views = [
    { id: 'REORDER', title: 'Reorder Recommendations', count: reorders.length, icon: Package },
    { id: 'SHORTBOOK', title: 'Shortbook', count: shortbookItems.length, icon: Bookmark },
  ] as const;
  const warehouseCount = reorders.filter(item => item.recommendedType === WAREHOUSE_CANDIDATE).length;
  const refresh = (
    <Button type="button" variant="secondary" size="icon" onClick={loadData} disabled={loading} aria-label="Refresh replenishment data" title="Refresh replenishment data">
      <RefreshCw size={16} className={loading ? 'animate-spin' : undefined} aria-hidden="true" />
    </Button>
  );

  return (
    <div className="space-y-6">
      <header className="reorder-hero">
        <div className="reorder-hero-layout">
          <div className="grid min-w-0 justify-items-start gap-5">
            <div className="flex min-w-0 items-start gap-3 sm:gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary sm:size-14">
                <Package size={28} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h1 className="text-foreground-strong">Reorder &amp; Shortbook</h1>
                <p className="mt-2 text-sm text-muted">Plan replenishment using demand, supplier lead times, and available stock.</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3" role="group" aria-label="Replenishment views">
              {views.map(({ id, title, count, icon: Icon }) => (
                <Button
                  key={id}
                  type="button"
                  variant={activeTab === id ? 'primary' : 'secondary'}
                  aria-pressed={activeTab === id}
                  onClick={() => setActiveTab(id)}
                  className="reorder-view-button max-w-full min-h-11 gap-2 px-4 text-left text-sm sm:px-5"
                >
                  <Icon size={18} className="shrink-0" aria-hidden="true" />
                  <span>{title} ({count})</span>
                </Button>
              ))}
            </div>
          </div>

          <img
            className="reorder-hero-art"
            src={`${import.meta.env.BASE_URL}images/reorder-shortbook.png`}
            width={1536}
            height={1024}
            alt=""
          />
        </div>
      </header>

      {activeTab === 'REORDER' && (
        <Card aria-busy={loading}>
          <div className="reorder-table-heading">
            <div className="flex min-w-0 items-center gap-3">
              <Layers size={21} className="shrink-0 text-foreground-strong" aria-hidden="true" />
              <h2 id="reorder-table-title" className="text-base font-semibold text-foreground-strong">
                Replenishment Candidates (Safety Stock &amp; Lead Time Demand)
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="warning" className="gap-1.5 rounded-full px-2.5 py-1.5">
                <MapPin size={15} className="shrink-0" aria-hidden="true" />
                {warehouseCount} Available in Central Warehouse
              </Badge>
              {refresh}
            </div>
          </div>

          <div className="overflow-x-auto" role="region" tabIndex={0} aria-labelledby="reorder-table-title">
            <table className="reorder-table">
              <thead className="bg-surface-elevated border-b border-border text-muted">
                <tr>
                  <th scope="col">Medicine Name</th>
                  <th scope="col" className="text-center">Available</th>
                  <th scope="col" className="text-center">Demand / Day</th>
                  <th scope="col" className="text-center">Days Cover</th>
                  <th scope="col" className="text-center">Reorder Point</th>
                  <th scope="col" className="text-center">Deficit</th>
                  <th scope="col" className="text-center">Pack Size</th>
                  <th scope="col" className="text-center">Recommended Qty</th>
                  <th scope="col" className="text-center">Fulfillment Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {reorders.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-muted">
                      {loading ? 'Loading reorder recommendations…' : 'No medicines are currently below the reorder threshold.'}
                    </td>
                  </tr>
                ) : (
                  reorders.map((r) => (
                    <tr key={r.medicineId} className="hover:bg-bg-card/40">
                      <td className="reorder-medicine">
                        <div className="flex items-start gap-3">
                          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                            <Package size={20} aria-hidden="true" />
                          </span>
                          <div>
                            <div className="font-semibold text-foreground-strong">{r.medicineName}</div>
                            {r.reason && <div className="mt-0.5 text-xs text-muted">{r.reason}</div>}
                          </div>
                        </div>
                      </td>
                      <td className="text-center font-semibold">{r.availableStock}</td>
                      <td className="text-center">{Number(r.avgDailyDemand ?? 0).toFixed(1)}</td>
                      <td className="text-center">
                        <Badge variant={r.daysOfCover < 7 ? 'danger' : 'neutral'}>{r.daysOfCover}d</Badge>
                      </td>
                      <td className="text-center">{r.reorderPoint}</td>
                      <td className="text-center"><Badge variant="warning">{r.calculatedDeficit}</Badge></td>
                      <td className="text-center">{r.packSize}</td>
                      <td className="text-center text-base font-bold text-primary">
                        {r.recommendedQuantity}
                      </td>
                      <td className="text-center">
                        {r.recommendedType === WAREHOUSE_CANDIDATE ? (
                          <Badge variant="warning" className="gap-1.5 whitespace-nowrap px-2.5 py-1.5">
                            <Warehouse size={15} aria-hidden="true" />
                            Warehouse Candidate{r.warehouseAvailableUnits != null && ` (${r.warehouseAvailableUnits} avail)`}
                          </Badge>
                        ) : (
                          <Badge variant="primary" className="gap-1.5 whitespace-nowrap px-2.5 py-1.5">
                            <Truck size={15} aria-hidden="true" />
                            Supplier PO{r.minimumOrderQuantity != null && ` (MOQ ${r.minimumOrderQuantity})`}
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {activeTab === 'SHORTBOOK' && (
        <Card aria-busy={loading}>
          <div className="reorder-table-heading">
            <div className="flex min-w-0 items-center gap-3">
              <Bookmark size={21} className="shrink-0 text-foreground-strong" aria-hidden="true" />
              <h2 id="shortbook-table-title" className="text-base font-semibold text-foreground-strong">
                Consolidated Shortages &amp; Out-of-Stock Demand
              </h2>
            </div>
            {refresh}
          </div>

          <div className="overflow-x-auto" role="region" tabIndex={0} aria-labelledby="shortbook-table-title">
            <table className="reorder-table">
              <thead className="bg-surface-elevated border-b border-border text-muted">
                <tr>
                  <th scope="col">Medicine &amp; Generic</th>
                  <th scope="col" className="text-center">Total Qty Needed</th>
                  <th scope="col" className="text-center">Requests Count</th>
                  <th scope="col" className="text-center">Customer Requests</th>
                  <th scope="col" className="text-center">Rx Shortages</th>
                  <th scope="col">Sources</th>
                  <th scope="col">Preferred Supplier</th>
                  <th scope="col">First / Last Requested</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shortbookItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-muted">
                      {loading ? 'Loading shortbook entries…' : 'No active shortage entries in shortbook.'}
                    </td>
                  </tr>
                ) : (
                  shortbookItems.map((sb) => (
                    <tr key={sb.medicineId} className="hover:bg-bg-card/40">
                      <td className="reorder-medicine">
                        <div className="flex items-start gap-3">
                          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                            <Package size={20} aria-hidden="true" />
                          </span>
                          <div>
                            <div className="font-semibold text-foreground-strong">{sb.medicineName}</div>
                            <div className="mt-0.5 text-xs text-muted">{sb.genericName || '—'}</div>
                          </div>
                        </div>
                      </td>
                      <td className="text-center text-base font-bold text-primary">
                        {sb.totalQuantityNeeded}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-bg-card text-foreground">
                          {sb.requestCount}x
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center">
                        {sb.customerRequestCount > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-warning bg-warning/10 px-2 py-0.5 rounded border border-warning/30">
                            <Users className="w-3 h-3" />
                            {sb.customerRequestCount}
                          </span>
                        ) : '0'}
                      </td>
                      <td className="py-3 px-3 text-center">
                        {sb.prescriptionShortageCount > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-violet bg-violet/10 px-2 py-0.5 rounded border border-violet/30">
                            <Stethoscope className="w-3 h-3" />
                            {sb.prescriptionShortageCount}
                          </span>
                        ) : '0'}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap gap-1">
                          {(sb.sources ?? []).map(s => (
                            <span key={s} className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-bg-card text-muted">
                              {s}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-muted">{sb.preferredSupplierName || '—'}</td>
                      <td className="py-3 px-4 text-[10px] text-muted">
                        <div>First: {sb.firstRequestedAt ? new Date(sb.firstRequestedAt).toLocaleDateString() : '—'}</div>
                        <div>Last: {sb.lastRequestedAt ? new Date(sb.lastRequestedAt).toLocaleDateString() : '—'}</div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
};
