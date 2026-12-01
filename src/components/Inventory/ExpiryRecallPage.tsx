import React, { useState, useEffect } from 'react';
import {
  ChartNoAxesColumnIncreasing,
  CheckCircle2,
  ChevronRight,
  Package,
  Pause,
  Play,
  Plus,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react';
import api from '../../lib/api';
import { formatInr } from '../../lib/formatInr';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import toast from 'react-hot-toast';
import '../../styles/expiry-recall.css';

const EXPIRY_WINDOWS = [
  { id: 'expired', label: 'Expired', firstDay: -Infinity, lastDay: 0 },
  { id: '0-30', label: '0–30D', firstDay: 1, lastDay: 30 },
  { id: '31-60', label: '31–60D', firstDay: 31, lastDay: 60 },
  { id: '61-90', label: '61–90D', firstDay: 61, lastDay: 90 },
  { id: '91-180', label: '91–180D', firstDay: 91, lastDay: 180 },
  { id: '181-365', label: '181–365D', firstDay: 181, lastDay: 365 },
] as const;

const EXPIRY_VIEWS = [
  { id: 'EXPIRY', label: 'Expiry Intelligence', icon: ChartNoAxesColumnIncreasing, color: 'text-primary' },
  { id: 'RECALL', label: 'Product Recalls', icon: TriangleAlert, color: 'text-warning' },
] as const;

const EXPIRY_ARTWORK = ['expiry-stock.png', 'recall-inspection.png'];

type ExpiryItem = {
  batchId: string;
  batchNumber: string;
  medicineName: string;
  expiryDate: string;
  daysUntilExpiry: number;
  quantityRemaining: number;
  avgDailyDemand?: number;
  riskQuantityUnits: number;
  totalCostExposurePaise: number;
  recommendedAction: string;
};

type ExpiryTotals = { totalUnits: number; totalCostExposurePaise: number };
type ExpiryRiskData = {
  items?: ExpiryItem[];
  buckets?: (ExpiryTotals & { bucket: string })[];
};

function ExpiryIllustrations() {
  const [paused, setPaused] = useState(false);
  const action = paused ? 'Resume illustrations' : 'Pause illustrations';
  const Icon = paused ? Play : Pause;

  return (
    <div className="expiry-recall-art" data-paused={paused}>
      <div className="expiry-recall-art-frame" aria-hidden="true">
        {EXPIRY_ARTWORK.map(file => (
          <img key={file} src={`${import.meta.env.BASE_URL}images/${file}`} width={1536} height={1024} alt="" />
        ))}
      </div>
      <button
        type="button"
        className="expiry-recall-art-control"
        aria-label={action}
        title={action}
        onClick={() => setPaused(value => !value)}
      >
        <Icon size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

export const ExpiryRecallPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'EXPIRY' | 'RECALL'>('EXPIRY');

  // Expiry state
  const [expiryData, setExpiryData] = useState<ExpiryRiskData | null>(null);
  const [expiryWindow, setExpiryWindow] = useState<(typeof EXPIRY_WINDOWS)[number]>(EXPIRY_WINDOWS[0]);
  const [expiryLoading, setExpiryLoading] = useState(true);

  // Recall state
  const [recallsLoading, setRecallsLoading] = useState(false);
  const [recalls, setRecalls] = useState<any[]>([]);
  const [selectedRecall, setSelectedRecall] = useState<any>(null);
  const [salesTrace, setSalesTrace] = useState<any>(null);
  const [rxTrace, setRxTrace] = useState<any[]>([]);
  const [showCreateRecallModal, setShowCreateRecallModal] = useState(false);
  const [medicines, setMedicines] = useState<any[]>([]);

  // Recall form
  const [recallRef, setRecallRef] = useState('');
  const [selectedProdId, setSelectedProdId] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [recallReason, setRecallReason] = useState('');
  const [severity, setSeverity] = useState('CLASS_I');

  const loadExpiryData = async () => {
    setExpiryLoading(true);
    try {
      const res = await api.get<{ data?: ExpiryRiskData }>('/inventory/expiry-risk', { params: { days: 365 } });
      setExpiryData(res.data?.data ?? null);
    } catch {
      toast.error('Failed to load expiry intelligence');
    } finally {
      setExpiryLoading(false);
    }
  };

  const loadRecalls = async () => {
    setRecallsLoading(true);
    try {
      const [recRes, medRes] = await Promise.all([
        api.get('/inventory/recalls'),
        api.get('/inventory/medicines'),
      ]);
      setRecalls(recRes.data?.data || []);
      setMedicines(medRes.data?.data || []);
    } catch {
      toast.error('Failed to load recalls');
    } finally {
      setRecallsLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'EXPIRY') {
      loadExpiryData();
    } else {
      loadRecalls();
    }
  }, [activeTab]);

  const handleCreateRecall = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/inventory/recalls', {
        recallReference: recallRef,
        productId: selectedProdId,
        batchNumber: batchNumber || null,
        manufacturer,
        reason: recallReason,
        severity,
      });
      toast.success('Recall draft registered');
      setShowCreateRecallModal(false);
      loadRecalls();
    } catch (err: any) {
      toast.error(err.response?.data?.error?.message || 'Failed to create recall');
    }
  };

  const handleActivateRecall = async (recallId: string) => {
    try {
      await api.post(`/inventory/recalls/${recallId}/activate`);
      toast.success('RECALL ACTIVATED: Inventory automatically locked across all stores!');
      loadRecalls();
    } catch (err: any) {
      toast.error(err.response?.data?.error?.message || 'Failed to activate recall');
    }
  };

  const handleViewTraces = async (recall: any) => {
    setSelectedRecall(recall);
    try {
      const [salesRes, rxRes] = await Promise.all([
        api.get(`/inventory/recalls/${recall.id}/trace/sales`),
        api.get(`/inventory/recalls/${recall.id}/trace/prescriptions`),
      ]);
      setSalesTrace(salesRes.data?.data);
      setRxTrace(rxRes.data?.data || []);
    } catch (err) {
      toast.error('Failed to fetch historical traces');
    }
  };

  const expiredWindow = expiryWindow.id === 'expired';
  const expiryItems = (expiryData?.items ?? []).filter(
    item => item.daysUntilExpiry >= expiryWindow.firstDay && item.daysUntilExpiry <= expiryWindow.lastDay,
  );
  const expiryTotals = expiryData?.buckets?.find(
    item => item.bucket.toLowerCase().match(/expired|\d+/g)?.join('-') === expiryWindow.id,
  ) ?? expiryItems.reduce<ExpiryTotals>(
    (totals, item) => ({
      totalUnits: totals.totalUnits + Number(item.quantityRemaining || 0),
      totalCostExposurePaise: totals.totalCostExposurePaise + Number(item.totalCostExposurePaise || 0),
    }),
    { totalUnits: 0, totalCostExposurePaise: 0 },
  );
  const refreshing = activeTab === 'EXPIRY' ? expiryLoading : recallsLoading;
  const refreshLabel = activeTab === 'EXPIRY' ? 'Refresh expiry data' : 'Refresh product recalls';
  const refreshButton = (
    <Button
      type="button"
      variant="secondary"
      size="icon"
      aria-label={refreshLabel}
      title={refreshLabel}
      disabled={refreshing}
      onClick={activeTab === 'EXPIRY' ? loadExpiryData : loadRecalls}
    >
      <RefreshCw size={15} className={refreshing ? 'animate-spin' : undefined} aria-hidden="true" />
    </Button>
  );

  return (
    <div className="space-y-6">
      <header className="expiry-recall-hero">
        <div className="expiry-recall-hero-layout">
          <div className="expiry-recall-heading flex items-start gap-3 min-w-0">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-amber-400 text-slate-950">
              <Package size={26} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h1 className="text-foreground-strong">Expiry &amp; Recalls</h1>
              <p className="mt-1 text-sm text-muted">Review expiry risks, manage recalls, and trace affected stock.</p>
            </div>
          </div>

          <Card className="expiry-recall-summary min-w-0 p-4 sm:p-5">
            <div className="expiry-recall-metric min-w-0" aria-live="polite" aria-busy={expiryLoading}>
              <p className="text-sm font-semibold text-muted">{expiredWindow ? 'Expired Units' : 'Expiring Units'}</p>
              <p className="mt-1 text-2xl sm:text-3xl leading-tight font-bold tabular-nums text-foreground-strong">
                {expiryData ? `${Number(expiryTotals.totalUnits ?? 0).toLocaleString('en-IN')} Units` : '—'}
              </p>
              {expiryData && <p className="mt-1 text-lg font-bold text-danger">{formatInr((expiryTotals.totalCostExposurePaise ?? 0) / 100)}</p>}
            </div>

            <div className="expiry-recall-actions grid min-w-0 content-center gap-3">
              <div className="expiry-recall-windows rounded-xl border border-border p-1" role="group" aria-label="Expiry window">
                {EXPIRY_WINDOWS.map(window => (
                  <button
                    key={window.id}
                    type="button"
                    aria-pressed={window.id === expiryWindow.id}
                    onClick={() => {
                      setExpiryWindow(window);
                      setActiveTab('EXPIRY');
                    }}
                    className="expiry-recall-window"
                  >
                    {window.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Expiry and recall views">
                {EXPIRY_VIEWS.map(({ id, label, icon: Icon, color }) => (
                  <Button
                    key={id}
                    type="button"
                    variant={activeTab === id ? 'primary' : 'secondary'}
                    aria-pressed={activeTab === id}
                    onClick={() => setActiveTab(id)}
                    className="expiry-recall-view min-w-0 justify-between gap-1.5 px-2 py-2 sm:px-3"
                  >
                    <Icon size={18} className={`shrink-0 ${color}`} aria-hidden="true" />
                    <span className="min-w-0 flex-1 text-left leading-tight">{label}</span>
                    <ChevronRight size={14} className="shrink-0" aria-hidden="true" />
                  </Button>
                ))}
              </div>
            </div>
          </Card>

          <ExpiryIllustrations />
        </div>
      </header>

      {activeTab === 'EXPIRY' && (
        <div className="space-y-6">
          {/* Expiry Risk Items Table */}
          <div className="bg-bg-surface rounded-xl border border-border overflow-hidden">
            <div className="flex items-center justify-between gap-3 p-4 border-b border-border">
              <h2 className="text-sm font-semibold text-foreground">
                {expiredWindow ? 'Expired batches' : `Batches expiring in ${expiryWindow.label.slice(0, -1)} days`}
              </h2>
              {refreshButton}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-foreground">
                <thead className="bg-bg-card border-b border-border text-[11px] font-bold text-muted uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Medicine & Batch</th>
                    <th className="py-3 px-3">Expiry Date</th>
                    <th className="py-3 px-3 text-right">Days Left</th>
                    <th className="py-3 px-3 text-right">Qty</th>
                    <th className="py-3 px-3 text-right">Daily Demand</th>
                    <th className="py-3 px-3 text-right">Risk Units</th>
                    <th className="py-3 px-3 text-right">Cost Exposure (₹)</th>
                    <th className="py-3 px-4 text-center">Action Recommendation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {expiryItems.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-muted">
                        {expiryData
                          ? (expiredWindow ? 'No expired batches found.' : 'No batches expiring in this window.')
                          : (expiryLoading ? 'Loading expiry batches…' : 'Couldn’t load expiry data.')}
                      </td>
                    </tr>
                  ) : (
                    expiryItems.map(it => (
                      <tr key={it.batchId} className="hover:bg-bg-card/40">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground">{it.medicineName}</div>
                          <div className="text-[10px] text-muted">Batch #{it.batchNumber}</div>
                        </td>
                        <td className="py-3 px-3 text-muted">{it.expiryDate}</td>
                        <td className="py-3 px-3 text-right font-mono font-bold">
                          <span className={it.daysUntilExpiry <= 30 ? 'text-danger' : 'text-foreground'}>
                            {it.daysUntilExpiry <= 0 ? 'EXPIRED' : `${it.daysUntilExpiry}d`}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono">{it.quantityRemaining}</td>
                        <td className="py-3 px-3 text-right font-mono text-muted">{it.avgDailyDemand?.toFixed(1) || '0.0'}</td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-warning">{it.riskQuantityUnits}</td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-danger">
                          ₹{(it.totalCostExposurePaise / 100).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                            it.recommendedAction === 'DISPOSE'
                              ? 'bg-danger/10 text-danger border border-danger/30'
                              : it.recommendedAction === 'PROMOTION_CANDIDATE'
                              ? 'bg-violet/10 text-violet border border-violet/30'
                              : it.recommendedAction === 'RETURN_TO_SUPPLIER'
                              ? 'bg-warning/10 text-warning border border-warning/30'
                              : 'bg-info/10 text-info border border-info/30'
                          }`}>
                            {it.recommendedAction.replace(/_/g, ' ')}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'RECALL' && (
        <div className="space-y-6">
          <div className="flex flex-wrap justify-between items-center gap-2">
            <h2 className="text-sm font-bold text-foreground">Registered Product Recalls</h2>
            <div className="flex items-center gap-2">
              {refreshButton}
              <Button type="button" variant="danger" onClick={() => setShowCreateRecallModal(true)}>
                <Plus size={16} aria-hidden="true" />
                Register New Recall
              </Button>
            </div>
          </div>

          {/* Recalls Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {recalls.length === 0 ? (
              <p className="col-span-full py-8 text-center text-muted text-xs">
                {recallsLoading ? 'Loading product recalls…' : 'No recalls registered.'}
              </p>
            ) : (
              recalls.map((r) => (
                <div key={r.id} className="p-4 bg-bg-surface rounded-xl border border-border space-y-3">
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-danger/10 text-danger border border-danger/30">
                        {r.severity} · {r.recall_type}
                      </span>
                      <h3 className="text-sm font-bold text-foreground mt-2">{r.product_name}</h3>
                      <p className="text-[11px] text-muted">
                        Ref: {r.recall_reference} {r.batch_number ? `· Batch #${r.batch_number}` : ''}
                      </p>
                    </div>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      r.status === 'ACTIVE'
                        ? 'bg-danger/10 text-danger border border-danger/30'
                        : 'bg-surface-alt/10 text-muted border border-border/30'
                    }`}>
                      {r.status}
                    </span>
                  </div>

                  <p className="text-xs text-muted line-clamp-2">Reason: {r.reason}</p>

                  <div className="flex justify-between items-center pt-2 border-t border-border">
                    {r.status === 'DRAFT' ? (
                      <button
                        onClick={() => handleActivateRecall(r.id)}
                        className="px-3 py-1 bg-danger text-foreground-strong text-xs font-bold rounded hover:bg-danger"
                      >
                        Activate & Lock Stock
                      </button>
                    ) : (
                      <span className="text-[11px] text-success font-semibold flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Stock Locked in POS/FEFO
                      </span>
                    )}

                    <button
                      onClick={() => handleViewTraces(r)}
                      className="text-xs font-bold text-accent-primary hover:underline"
                    >
                      Trace Sales & Patients &rarr;
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Recall Trace Modal */}
      {selectedRecall && salesTrace && (
        <div className="fixed inset-0 bg-black/60  z-50 flex items-center justify-center p-4">
          <div className="bg-bg-surface border border-border rounded-xl max-w-2xl w-full p-5 space-y-4 max-h-[85vh] overflow-y-auto custom-scrollbar shadow-2xl">
            <div className="flex justify-between items-center pb-3 border-b border-border">
              <div>
                <h2 className="text-base font-bold text-foreground">Recall Historical Traceability Report</h2>
                <p className="text-xs text-muted">{selectedRecall.product_name} · Ref: {selectedRecall.recall_reference}</p>
              </div>
              <button onClick={() => setSelectedRecall(null)} className="text-muted hover:text-foreground text-sm font-bold">
                ✕
              </button>
            </div>

            {/* Metrics */}
            <div className="grid grid-cols-4 gap-3">
              <div className="p-3 bg-bg-card rounded-lg border border-border">
                <p className="text-[10px] uppercase font-bold text-muted">Sold Units</p>
                <p className="text-base font-bold text-foreground mt-0.5">{salesTrace.totalUnitsSold}</p>
              </div>
              <div className="p-3 bg-bg-card rounded-lg border border-border">
                <p className="text-[10px] uppercase font-bold text-muted">Invoices</p>
                <p className="text-base font-bold text-foreground mt-0.5">{salesTrace.totalInvoicesCount}</p>
              </div>
              <div className="p-3 bg-bg-card rounded-lg border border-border">
                <p className="text-[10px] uppercase font-bold text-muted">Known Patients</p>
                <p className="text-base font-bold text-success mt-0.5">{salesTrace.identifiedCustomersCount}</p>
              </div>
              <div className="p-3 bg-bg-card rounded-lg border border-border">
                <p className="text-[10px] uppercase font-bold text-muted">Rx Dispensed</p>
                <p className="text-base font-bold text-violet mt-0.5">{rxTrace.length}</p>
              </div>
            </div>

            {/* Invoices List */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold text-muted uppercase tracking-wider">Affected Sale Invoices</h3>
              <div className="border border-border rounded-lg max-h-48 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-bg-card text-[10px] font-bold text-muted uppercase">
                    <tr>
                      <th className="p-2">Invoice #</th>
                      <th className="p-2">Date</th>
                      <th className="p-2">Customer Name</th>
                      <th className="p-2">Phone</th>
                      <th className="p-2 text-right">Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {salesTrace.invoices.map((inv: any) => (
                      <tr key={inv.saleId}>
                        <td className="p-2 font-mono">{inv.invoiceNumber}</td>
                        <td className="p-2 text-muted">{new Date(inv.saleDate).toLocaleDateString()}</td>
                        <td className="p-2 font-semibold">{inv.customerName}</td>
                        <td className="p-2 text-muted">{inv.customerPhone || '—'}</td>
                        <td className="p-2 text-right font-bold">{inv.quantitySold}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Recall Modal */}
      {showCreateRecallModal && (
        <div className="fixed inset-0 bg-black/60  z-50 flex items-center justify-center p-4">
          <div className="bg-bg-surface border border-border rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <h2 className="text-base font-bold text-foreground">Register Product Recall</h2>
            <form onSubmit={handleCreateRecall} className="space-y-3 text-xs">
              <div>
                <label className="text-muted block mb-1">Recall Reference / Order Number</label>
                <input
                  type="text"
                  placeholder="e.g. CDSCO-2026-REC-098"
                  value={recallRef}
                  onChange={(e) => setRecallRef(e.target.value)}
                  className="w-full bg-bg-card border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="text-muted block mb-1">Product</label>
                <select
                  value={selectedProdId}
                  onChange={(e) => setSelectedProdId(e.target.value)}
                  className="w-full bg-bg-card border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none"
                  required
                >
                  <option value="">-- Select Product --</option>
                  {medicines.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-muted block mb-1">Batch Number (Optional - Leave blank for whole product)</label>
                <input
                  type="text"
                  placeholder="e.g. BATCH-991A"
                  value={batchNumber}
                  onChange={(e) => setBatchNumber(e.target.value)}
                  className="w-full bg-bg-card border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none"
                />
              </div>

              <div>
                <label className="text-muted block mb-1">Manufacturer</label>
                <input
                  type="text"
                  placeholder="e.g. Cipla Ltd / Sun Pharma"
                  value={manufacturer}
                  onChange={(e) => setManufacturer(e.target.value)}
                  className="w-full bg-bg-card border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none"
                />
              </div>

              <div>
                <label className="text-muted block mb-1">Severity / Classification</label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value)}
                  className="w-full bg-bg-card border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none"
                >
                  <option value="CLASS_I">Class I (Critical / Health Hazard)</option>
                  <option value="CLASS_II">Class II (Temporary / Reversible Risk)</option>
                  <option value="CLASS_III">Class III (Minor / Administrative Defect)</option>
                </select>
              </div>

              <div>
                <label className="text-muted block mb-1">Recall Reason / Statutory Notice</label>
                <textarea
                  rows={3}
                  placeholder="Describe failure reason, test report, or government circular..."
                  value={recallReason}
                  onChange={(e) => setRecallReason(e.target.value)}
                  className="w-full bg-bg-card border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreateRecallModal(false)}
                  className="px-3 py-1.5 text-muted hover:text-foreground font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-danger text-foreground-strong font-bold rounded-lg hover:bg-danger"
                >
                  Save Recall Draft
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
