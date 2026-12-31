import { PaymentReview, useScreen, useBillQuote, type Screen } from '@/workspace/BillTools';
import { isAxiosError } from 'axios';
import QRCode from 'react-native-qrcode-svg';
import { ScrollView } from 'react-native';
import { LostSale } from '@/workspace/Trade';
import { drawerConnected, toggleDrawer, pulseDrawer } from '@/workspace/drawer';
import { useQuery } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useShopAction, useWork } from '@/workspace/work/context';
import { useAuthStore } from '@/stores/authStore';
import { useView } from '@/workspace/session';
import { useWalkInDraft } from '@/lib/useWalkInDraft';
import { useBillDraft, type DraftSaveStatus, type ServerDraftSnapshot } from '@/lib/useBillDraft';
import { checkoutJournal } from '@/lib/checkoutJournal';
import { visitCart, checkVisitCart } from '@/stores/visitBill';
import { useResource } from '@/workspace/owner/api';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { View, Pressable, Platform, Image } from 'react-native';
import {
  ScanBarcode,
  Minus,
  Plus,
  Trash2,
  X,
  Check,
  ShoppingCart,
  Banknote,
  Smartphone,
  CreditCard,
  Wallet,
} from 'lucide-react-native';
import Scanner from '@/workspace/Scanner';
import {
  useCartStore,
  createCartStore,
  getTabCartStore,
  dropTabCartStore,
  allocateMedicineAcrossBatches,
  type CartItem,
  type PaymentMode,
  type SellableBatchOption,
} from '@/stores/cartStore';
import { type SearchResult } from '@/hooks/useProductSearch';
import { resolveBatchFromMedicineDetail } from '@/services/productLookupService';
import { buildCreateSalePayload } from '@/api/sales';
import { ProfitLossDialog, PricingModeSwitchDialog } from '@/workspace/PnLModal';
import { BatchPriceDrawer, StockAdjustDrawer } from '@/workspace/PosDrawers';
import {
  resolveItemRateForMode,
  type BillingUnitType,
  type PricingMode,
} from '@/lib/billCalculations';
import { buildUpiPaymentUri } from '@/lib/upiPaymentUri';
import { UpiPaymentSheet, type UpiModalState } from '@/components/pos/UpiPaymentSheet';
import {
  Page,
  T,
  Col,
  Line,
  Panel,
  Act,
  Field,
  Dialog,
  Problem,
  Badge,
  useSpace,
  grow,
} from '@/workspace/ui';
import {
  useGet,
  api,
  read,
  keyOf,
  money,
  useJob,
  useKeys,
  useDelay,
  notify,
  type Row,
} from '@/workspace/data';
import { MedicineSearch } from '@/workspace/MedicineSearch';
import { printBill } from '@/workspace/files';
const round = (x: number) => Math.round(x * 100) / 100;
export default function Checkout() {
  const { visitRx } = useLocalSearchParams<{ visitRx?: string }>();
  const branch = useWork().active?.branch_id;
  const user = useAuthStore((s) => s.user?.id);
  const query = useResource(
    '/medical/operations/visit-prescriptions/' + visitRx + '/bill',
    { scope: branch },
    !!visitRx,
  );
  if (visitRx && (!query.data || query.error))
    return (
      <Page title="Visit bill">
        <T>{query.error ? 'This prescription cannot be loaded.' : 'Loading prescription…'}</T>
        <Problem error={query.error} retry={query.refetch} />
        <Act label="Back to pharmacy" onPress={() => router.back()} />
      </Page>
    );
  return <Bills key={[user, branch, visitRx].join(':')} initial={visitRx ? query.data : undefined} />;
}
type TabMeta = {
  mode: 'RETAIL' | 'WHOLESALE';
  customerName?: string;
  lineCount: number;
  total: number;
  draftStatus?: DraftSaveStatus;
};

function restoreStoreFromDraft(tabId: string, snap: ServerDraftSnapshot) {
  const store = getTabCartStore(tabId);
  const items: CartItem[] = (snap.cart_snapshot || [])
    .filter((i) => i.medicine && i.batch && Number(i.qty) > 0)
    .map((i) => ({
      lineId: i.lineId || randomUUID(),
      product: i.product || {
        id: i.medicine,
        name: 'Medicine',
        genericName: '',
        manufacturer: '',
        schedule: '',
      },
      batchId: i.batch,
      batchNumber: i.batchNumber,
      expiry: i.expiry,
      qty: Number(i.qty),
      freeQty: i.freeQty ? Number(i.freeQty) : 0,
      unitType: i.unitType || 'BASE',
      packSize: i.packSize ? Number(i.packSize) : undefined,
      stripsPerBox: i.stripsPerBox ? Number(i.stripsPerBox) : undefined,
      customUnitPrice: i.customUnitPrice != null ? Number(i.customUnitPrice) : null,
      customRatePaise: i.customRatePaise != null ? Number(i.customRatePaise) : null,
      retailRate: i.retailRate != null ? Number(i.retailRate) : null,
      wholesaleRate: i.wholesaleRate != null ? Number(i.wholesaleRate) : null,
      wholesalePrice: i.wholesalePrice != null ? Number(i.wholesalePrice) : null,
      purchasePrice: i.purchasePrice != null ? Number(i.purchasePrice) : null,
      maxQty: Number(i.maxQty || i.qty),
      mrp: Number(i.mrp || 0),
      discountPct: Number(i.discountPct || 0),
      gstRate: Number(i.gstRate || 0),
    }));
  const mode = snap.totals_snapshot?.paymentMode || 'cash';
  store.setState({
    items,
    customerId: snap.customer_id || null,
    paymentMode: mode,
    checkout: null,
  });
}

function Bills({ initial }: { initial?: Row }) {
  const user = useAuthStore((s) => s.user),
    branch = useWork().active?.branch_id,
    { c, muted } = useSpace();
  const registry = ['bills', user?.id, branch, initial?.id || 'counter'].join('.');
  const [tabs, setTabs] = useState<string[]>([]),
    [index, select] = useState(0);
  const [restored, setRestored] = useState<Record<string, ServerDraftSnapshot>>({});
  const [tabMeta, setTabMeta] = useState<Record<string, TabMeta>>({});
  const [closePrompt, setClosePrompt] = useState<string | null>(null);
  const [closingBusy, setClosingBusy] = useState(false);
  const screen = useScreen();

  useEffect(() => {
    let live = true;
    const init = async () => {
      let saved: string | null = null;
      let localTabs: string[] | null = null;
      try {
        saved = await checkoutJournal(registry);
        if (saved) localTabs = JSON.parse(saved);
      } catch {
        localTabs = null;
      }

      let serverDrafts: ServerDraftSnapshot[] = [];
      if (!initial && user?.id && branch) {
        try {
          const res = await api.get('/pos/drafts');
          serverDrafts = Array.isArray(res.data?.data) ? res.data.data : [];
        } catch {
          serverDrafts = [];
        }
      }
      if (!live) return;

      const restoredMap: Record<string, ServerDraftSnapshot> = {};
      const seededMeta: Record<string, TabMeta> = {};
      for (const d of serverDrafts) {
        restoredMap[d.draft_id] = d;
        restoreStoreFromDraft(d.draft_id, d);
        seededMeta[d.draft_id] = {
          mode: d.totals_snapshot?.mode === 'WHOLESALE' ? 'WHOLESALE' : 'RETAIL',
          customerName: d.customer_snapshot?.name || undefined,
          lineCount: Array.isArray(d.cart_snapshot) ? d.cart_snapshot.length : 0,
          total: Number(d.totals_snapshot?.amount || 0),
          draftStatus: 'saved',
        };
      }

      let nextTabs = localTabs && localTabs.length ? [...localTabs] : [];
      if (serverDrafts.length > 0) {
        const serverIds = serverDrafts.map((d) => d.draft_id);
        const onlyEmptyPlaceholder =
          nextTabs.length === 1 && !getTabCartStore(nextTabs[0]).getState().items.length && !serverIds.includes(nextTabs[0]);
        if (!nextTabs.length || onlyEmptyPlaceholder) {
          nextTabs = serverIds;
        } else {
          for (const sid of serverIds) {
            if (!nextTabs.includes(sid)) nextTabs.push(sid);
          }
        }
      }
      if (!nextTabs.length) {
        nextTabs = [randomUUID()];
      }
      try {
        await checkoutJournal(registry, saved, JSON.stringify(nextTabs));
      } catch {
        // A second window may have initialized the registry while drafts loaded.
        const latest = await checkoutJournal(registry).catch(() => null);
        if (latest && latest !== saved) nextTabs = JSON.parse(latest);
      }
      if (!live) return;
      // Pick up customer pre-selected from Patients view when opening fresh counter.
      const pendingCustomer = !initial ? useCartStore.getState().customerId : null;
      if (pendingCustomer) {
        const firstStore = getTabCartStore(nextTabs[0]);
        if (!firstStore.getState().customerId) {
          firstStore.getState().setCustomer(pendingCustomer);
        }
        useCartStore.getState().setCustomer(null);
      }

      setRestored(restoredMap);
      setTabMeta((prev) => ({ ...seededMeta, ...prev }));
      setTabs(nextTabs);
    };
    void init();
    return () => {
      live = false;
    };
  }, [registry, initial?.id, user?.id, branch]);

  const change = (i: number) => {
    if (index !== i) screen.clear();
    select(i);
  };

  const addTab = () => {
    if (!tabs.length) return;
    const id = randomUUID();
    const next = [...tabs, id];
    void checkoutJournal(registry, JSON.stringify(tabs), JSON.stringify(next))
      .then(() => {
        setTabs(next);
        change(next.length - 1);
      })
      .catch(() => notify('Bill tabs changed. Reopen the counter.', 'error'));
  };

  const removeTabNow = async (tabId: string, deleteServerDraft = true) => {
    const pos = tabs.indexOf(tabId);
    if (pos === -1 || tabs.length <= 1) return;
    const next = tabs.filter((t) => t !== tabId);
    try {
      await checkoutJournal(registry, JSON.stringify(tabs), JSON.stringify(next));
      if (deleteServerDraft && !initial) {
        try {
          await api.delete('/pos/drafts/' + tabId);
        } catch {
          /* ignore */
        }
      }
      dropTabCartStore(tabId);
      setRestored((prev) => {
        const copy = { ...prev };
        delete copy[tabId];
        return copy;
      });
      setTabMeta((prev) => {
        const copy = { ...prev };
        delete copy[tabId];
        return copy;
      });
      setTabs(next);
      setClosePrompt(null);
      if (index === pos) change(Math.max(0, pos - 1));
      else if (index > pos) select(index - 1);
    } catch {
      notify('Check other tabs', 'error');
    }
  };

  const parkAndClose = async (tabId: string) => {
    const store = getTabCartStore(tabId).getState();
    const snap = restored[tabId];
    setClosingBusy(true);
    try {
      await api.post('/pos/park', {
        cart: store.items.map((i) => ({ medicine: i.product.id, batch: i.batchId, qty: i.qty })),
        customer: { id: store.customerId },
        totals: {
          discount: snap?.totals_snapshot?.discount || '',
          unit: snap?.totals_snapshot?.unit || '₹',
          amount: tabMeta[tabId]?.total ?? store.getTotal(),
          prices: [],
        },
        notes: 'Parked from tab',
      });
      await removeTabNow(tabId, true);
      notify('Bill parked and tab closed.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not park bill.', 'error');
    } finally {
      setClosingBusy(false);
    }
  };

  useKeys((e) => {
    if (document.querySelector('[aria-modal="true"]') || !tabs.length) return;
    if (e.altKey && (e.key === 'n' || e.key === 'N') && !initial) {
      e.preventDefault();
      if (!e.repeat) addTab();
    } else if (e.altKey && (e.key === 'j' || e.key === 'J') && tabs.length > 1) {
      e.preventDefault();
      change((index + 1) % tabs.length);
    }
  });

  const promptIndex = closePrompt ? tabs.indexOf(closePrompt) : -1;

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderColor: c.border }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ alignItems: 'center', gap: 8 }}
        >
          {tabs.map((id, i) => {
            const active = index === i;
            const meta = tabMeta[id];
            const storeItems = getTabCartStore(id).getState().items;
            const lineCount = meta?.lineCount ?? storeItems.length;
            const total = meta?.total ?? getTabCartStore(id).getState().getTotal();
            const modeLabel = meta?.mode === 'WHOLESALE' ? 'Wholesale' : 'Retail';
            const customerLabel = meta?.customerName || 'Walk-in';
            const canClose = tabs.length > 1 && !(initial && i === 0);
            return (
              <View
                key={id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  borderWidth: 1,
                  borderColor: active ? c.primary : c.border,
                  borderBottomWidth: active ? 3 : 1,
                  borderBottomColor: active ? c.primary : c.border,
                  backgroundColor: active ? c.primaryLight : c.surface,
                  borderRadius: 10,
                  overflow: 'hidden',
                }}
              >
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => change(i)}
                  style={{ paddingHorizontal: 11, paddingVertical: 6, gap: 2 }}
                >
                  <Line style={{ gap: 6, flexWrap: 'nowrap' }}>
                    <T bold={active} size={13} color={active ? c.primary : c.text.primary}>
                      {(initial && i === 0 ? 'Rx bill ' : 'Bill ') + (i + 1)}
                    </T>
                    <View
                      style={{
                        paddingHorizontal: 6,
                        paddingVertical: 1,
                        borderRadius: 5,
                        backgroundColor: meta?.mode === 'WHOLESALE' ? c.accentLight : c.surface,
                        borderWidth: 1,
                        borderColor: c.border,
                      }}
                    >
                      <T size={10} bold color={meta?.mode === 'WHOLESALE' ? c.accent : muted}>
                        {modeLabel}
                      </T>
                    </View>
                  </Line>
                  <T size={11} muted lines={1}>
                    {customerLabel} · {lineCount} {lineCount === 1 ? 'line' : 'lines'} · {money(total)}
                  </T>
                </Pressable>
                {canClose && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={'Close Bill ' + (i + 1)}
                    onPress={() => {
                      const hasLines =
                        (meta?.lineCount ?? getTabCartStore(id).getState().items.length) > 0 ||
                        !!getTabCartStore(id).getState().customerId;
                      if (hasLines) setClosePrompt(id);
                      else void removeTabNow(id, true);
                    }}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 10,
                      alignSelf: 'stretch',
                      justifyContent: 'center',
                    }}
                  >
                    <X size={14} color={muted} />
                  </Pressable>
                )}
              </View>
            );
          })}
          <Act
            label="+ New bill"
            compact
            disabled={!tabs.length || !!initial}
            kind="soft"
            onPress={addTab}
          />
          {tabs.length > 1 && (
            <Act
              label="Next · Alt+J"
              compact
              kind="outline"
              onPress={() => change((index + 1) % tabs.length)}
            />
          )}
          {screen.panel}
        </ScrollView>
      </View>
      {tabs.map((id, i) => (
        <Sale
          key={id}
          initial={i === 0 ? initial : undefined}
          restored={restored[id]}
          active={index === i}
          tab={id}
          first={i === 0}
          tabs={tabs}
          screen={screen}
          onMeta={(nextMeta) =>
            setTabMeta((prev) => {
              const cur = prev[id];
              if (
                cur &&
                cur.mode === nextMeta.mode &&
                cur.customerName === nextMeta.customerName &&
                cur.lineCount === nextMeta.lineCount &&
                cur.total === nextMeta.total &&
                cur.draftStatus === nextMeta.draftStatus
              )
                return prev;
              return { ...prev, [id]: nextMeta };
            })
          }
          close={
            tabs.length > 1 && !(initial && i === 0)
              ? () => {
                  const hasLines =
                    (tabMeta[id]?.lineCount ?? getTabCartStore(id).getState().items.length) > 0;
                  if (hasLines) setClosePrompt(id);
                  else void removeTabNow(id, true);
                }
              : undefined
          }
        />
      ))}
      <Dialog
        title={promptIndex >= 0 ? `Close Bill ${promptIndex + 1}?` : 'Close bill?'}
        open={!!closePrompt}
        close={() => !closingBusy && setClosePrompt(null)}
      >
        <T>This bill has unsaved counter items. Park it for later recall or discard this draft tab.</T>
        <Line>
          <Act
            label="Park & close"
            busy={closingBusy}
            onPress={() => closePrompt && void parkAndClose(closePrompt)}
          />
          <Act
            label="Discard & close"
            kind="danger"
            disabled={closingBusy}
            onPress={() => closePrompt && void removeTabNow(closePrompt, true)}
          />
          <Act
            label="Cancel"
            kind="outline"
            disabled={closingBusy}
            onPress={() => setClosePrompt(null)}
          />
        </Line>
      </Dialog>
    </View>
  );
}
function Sale({
  initial,
  restored,
  active,
  tab,
  first,
  tabs,
  screen,
  onMeta,
  close,
}: {
  initial?: Row;
  restored?: ServerDraftSnapshot;
  active: boolean;
  tab: string;
  first: boolean;
  tabs: string[];
  screen: Screen;
  onMeta: (meta: TabMeta) => void;
  close?: () => void;
}) {
  // Snapshot a linked bill in its own store so the regular counter cart stays intact.
  const [rx] = useState(initial);
  const [preferred, prefer] = useState<Record<string, string>>({});
  const [useBill] = useState(() => {
    if (!rx) return getTabCartStore(tab);
    const store = createCartStore();
    store.setState({ customerId: rx.customer?.id, items: visitCart(rx) });
    return store;
  });
  const cart = useBill(),
    { width, phone, c, muted, subtle } = useSpace(),
    small = width < 1024,
    job = useJob(),
    allow = useShopAction('medical.pos.operate'),
    canDiscount = useShopAction('medical.approve'),
    canAdjustStock = useShopAction('medical.inventory.manage'),
    canDispense = useShopAction('medical.dispense');
  const user = useAuthStore((s) => s.user);
  const clinic = useView((s) => s.id) || user?.clinicId;
  const branch = useWork().active?.branch_id;
  const gateway = useQuery({
    queryKey: ['/counter/upi', user?.id, clinic, branch],
    enabled: allow,
    queryFn: ({ signal }) => read('/counter/upi', undefined, signal),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
  });
  const ownerTab = JSON.parse(gateway.data?.hold?.checkout || gateway.data?.pending?.checkout || '{}').tab_id;
  const ownsPayment = tabs.includes(ownerTab) ? ownerTab === tab : first;
  const pending = ownsPayment ? gateway.data?.pending : null;
  const hold = ownsPayment && !pending ? gateway.data?.hold : null;
  const drawerSlot = ['checkout', user?.id, clinic, branch].join('.');
  const slot = drawerSlot + (first ? '' : '.' + tab);
  const [journal, setJournal] = useState<{ slot: string; key: string | null }>();
  const [loadError, setLoadError] = useState(false);
  const [reload, retryLoad] = useState(0);
  useEffect(() => {
    let active = true;
    setLoadError(false);
    checkoutJournal(slot).then(
      (key) => {
        if (active) setJournal({ slot, key });
      },
      () => {
        if (active) setLoadError(true);
      },
    );
    return () => {
      active = false;
    };
  }, [slot, reload]);
  const packs = useGet<Row[]>('/trade/packs', undefined, allow);
  const [shelf, showShelf] = useState(false),
    [connected, connect] = useState(() => drawerConnected(drawerSlot));
  const parked = useQuery({
    queryKey: ['/pos/parked', branch, user?.id],
    enabled: shelf,
    queryFn: () => read<Row[]>('/pos/parked'),
    staleTime: 0,
    gcTime: 0,
  });
  const [tender, setTender] = useState<'cash' | 'upi' | 'card'>(
    () => (restored?.totals_snapshot?.tender as 'cash' | 'upi' | 'card') || 'cash',
  );
  const [addresses, setAddresses] = useState<Record<string, string>>(
    () => restored?.totals_snapshot?.addresses || {},
  );
  const [selectedLineKey, setSelectedLineKey] = useState<string | null>(
    () => restored?.totals_snapshot?.selectedLineKey || null,
  );
  const [batchPicker, setBatchPicker] = useState<{ line: CartItem; options: SellableBatchOption[] } | null>(
    null,
  );
  const scrollRef = useRef<ScrollView | null>(null);
  const scrollYRef = useRef(Number(restored?.totals_snapshot?.scrollOffset || 0));
  const lastFocusRef = useRef<HTMLElement | null>(null);
  const captureFocus = () => {
    if (Platform.OS === 'web' && typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      lastFocusRef.current = document.activeElement;
    }
  };
  const restoreFocus = () => {
    if (Platform.OS === 'web') {
      requestAnimationFrame(() => {
        lastFocusRef.current?.focus?.();
        lastFocusRef.current = null;
      });
    }
  };
  const restricted = cart.items.filter(
    (item, index, all) =>
      item.product.schedule === 'SCHEDULE_H1' &&
      all.findIndex((other) => other.product.id === item.product.id) === index,
  );
  const needsRx = cart.items.some((i) => i.product.prescriptionRequired);
  const draft = useWalkInDraft(
    slot,
    !!user?.id && !!branch && !rx && journal?.slot === slot,
    cart.items,
    !cart.customerId && !needsRx && cart.paymentMode === 'cash',
  );
  const [scanner, scan] = useState(false),
    [code, setCode] = useState(''),
    [seed, refresh] = useState(0);
  const [customerIndex, highlight] = useState(0);
  const [search, find] = useState(''),
    term = useDelay(search),
    [discount, off] = useState(() => String(restored?.totals_snapshot?.discount || '')),
    [unit, changeUnit] = useState(() => (restored?.totals_snapshot?.unit === '%' ? '%' : '₹')),
    [paid, pay] = useState(() => String(restored?.totals_snapshot?.paid || '')),
    [billPricingMode, setBillPricingMode] = useState<PricingMode>(() =>
      restored?.totals_snapshot?.mode === 'WHOLESALE' ? 'WHOLESALE' : 'RETAIL',
    ),
    [modeSwitchPrompt, setModeSwitchPrompt] = useState<{
      target: PricingMode;
      customerName?: string | null;
    } | null>(null),
    [pnlOpen, setPnlOpen] = useState(false),
    [priceDrawerOpen, setPriceDrawerOpen] = useState(false),
    [stockDrawerOpen, setStockDrawerOpen] = useState(false),
    [clear, arm] = useState(false),
    [upi, open] = useState<UpiModalState>('closed');
  const customers = useGet<Row[]>(
    '/customers',
    { q: term, limit: 6 },
    !cart.customerId && term.trim().length >= 2,
  );
  const customer = useGet('/customers/' + cart.customerId, undefined, !!cart.customerId);
  const shop = useGet('/clinics/me'),
    vpa = shop.data?.upi_vpa || '',
    name = shop.data?.name || 'Medical shop';
  const eligibleAfterLineRupees = cart.items.reduce((sum, i) => {
    const rate =
      i.customUnitPrice != null
        ? i.customUnitPrice
        : resolveItemRateForMode(
            {
              cartKey: i.cartKey ?? i.batchId,
              quantity: i.qty,
              mrp: i.mrp,
              retailRate: i.retailRate,
              wholesaleRate: i.wholesaleRate,
              wholesale: i.wholesalePrice,
              packSize: i.packSize,
              discountPct: i.discountPct,
              customUnitPrice: i.customUnitPrice,
            },
            billPricingMode,
          );
    const lineDisc = canDiscount ? Math.min(100, Math.max(0, Number(i.discountPct) || 0)) : 0;
    return sum + rate * i.qty * (1 - lineDisc / 100);
  }, 0);
  const billDiscountRupees = !canDiscount
    ? 0
    : unit === '%'
      ? round((eligibleAfterLineRupees * Math.min(100, Math.max(0, Number(discount) || 0))) / 100)
      : Math.max(0, Number(discount) || 0);
  const requested = cart.items.map((i, idx) => ({
    ...i.allocation,
    line_id: i.lineId || `${i.batchId}:${idx}`,
    medicine_id: i.product.id,
    batch_id: i.batchId,
    quantity: i.qty,
    free_quantity: i.freeQty || 0,
    pricing_mode: billPricingMode,
    ...(i.unitType ? { unit_type: i.unitType } : {}),
    ...(i.customUnitPrice != null ? { unit_price: i.customUnitPrice } : {}),
    ...(i.customRatePaise != null ? { strip_rate_paise: i.customRatePaise } : {}),
    mrp: i.mrp,
    gst_rate: i.gstRate,
    discount_pct: canDiscount ? Math.min(100, Math.max(0, Number(i.discountPct) || 0)) : 0,
  }));
  const quote = useBillQuote(
    {
      tab_id: tab,
      customer_id: cart.customerId,
      visit_prescription_id: rx?.id,
      pricing_mode: billPricingMode,
      discount: canDiscount ? billDiscountRupees : 0,
      items: requested,
    },
    active && allow && !hold && !pending,
    restored?.totals_snapshot?.priceOverrides || [],
  );
  const items = quote.items,
    rows = quote.rows;
  const base = rows.reduce((s, l) => s + l.gross, 0) / 100;
  const gst = rows.reduce((s, l) => s + (l.total - Math.round((l.total * 100) / (100 + l.gst))), 0) / 100;
  const due = quote.current;
  const saving = round(rows.reduce((s, l) => s + l.list, 0) / 100 - due);
  const busyElsewhere = !ownsPayment && !!(gateway.data?.pending || gateway.data?.hold);
  const [preview, setPreview] = useState(false);
  const previewable =
    !busyElsewhere &&
    !quote.blocked &&
    !!rows.length &&
    (rx || rows.every((row) => row.quantity <= row.available));
  useEffect(() => {
    if (!active || !screen.linked) setPreview(false);
  }, [active, screen.linked]);
  useEffect(() => {
    if (active && scrollYRef.current > 0) {
      requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: scrollYRef.current, animated: false }));
    }
  }, [active]);
  useEffect(() => {
    if (!active || !preview || pending || hold) return;
    if (!rows.length || !previewable) {
      screen.clear();
      return;
    }
    void screen.preview(rows).catch(() => setPreview(false));
  }, [preview, quote.q.data, previewable, active, hold, pending]);
  const mode = cart.paymentMode,
    credit = mode === 'credit',
    received = paid.trim() ? Number(paid) : credit ? 0 : due,
    balance = Math.max(0, round(due - received)),
    limit = Number(customer.data?.credit_limit || 0);
  const activeBillMode: 'RETAIL' | 'WHOLESALE' =
    billPricingMode === 'WHOLESALE' || rows.some((r) => r.override || r.wholesaleSales > 0)
      ? 'WHOLESALE'
      : 'RETAIL';
  const billDraft = useBillDraft({
    draftId: tab,
    enabled: !rx && !!user?.id && !!branch && journal?.slot === slot && !hold && !pending && !draft.saved,
    initialVersion: restored?.draft_version ?? 1,
    items: cart.items,
    customerId: cart.customerId,
    customerName: customer.data?.name || restored?.customer_snapshot?.name || null,
    customerPhone: customer.data?.phone || restored?.customer_snapshot?.phone || null,
    extras: {
      mode: activeBillMode,
      discount,
      unit,
      paymentMode: mode,
      tender,
      paid,
      addresses,
      priceOverrides: quote.overrides,
      selectedLineKey,
      scrollOffset: scrollYRef.current,
    },
  });
  useEffect(() => {
    onMeta({
      mode: activeBillMode,
      customerName: cart.customerId ? customer.data?.name || restored?.customer_snapshot?.name || 'Customer' : undefined,
      lineCount: cart.items.length,
      total: rows.length ? due : cart.getTotal(),
      draftStatus: billDraft.status,
    });
  }, [
    onMeta,
    activeBillMode,
    cart.customerId,
    customer.data?.name,
    restored?.customer_snapshot?.name,
    cart.items.length,
    due,
    rows.length,
    billDraft.status,
  ]);
  const reset = () => {
    setPreview(false);
    screen.clear();
    quote.reset();
    setAddresses({});
    setBillPricingMode('RETAIL');
    setModeSwitchPrompt(null);
    setPnlOpen(false);
    setPriceDrawerOpen(false);
    setStockDrawerOpen(false);
    setSelectedLineKey(null);
    scrollYRef.current = 0;
    void billDraft.discard();
    cart.clearCart();
    if (rx) router.replace('/work/pharmacy' as never);
    setTender('cash');
    off('');
    pay('');
    find('');
    setCode('');
    arm(false);
    refresh((x) => x + 1);
  };
  function park() {
    if (rx || !items.length || job.pending || !allow || journal?.key || pending) return;
    return job.run(async () => {
      await api.post('/pos/park', {
        cart: cart.items.map((i) => ({ medicine: i.product.id, batch: i.batchId, qty: i.qty })),
        customer: { id: cart.customerId },
        totals: {
          discount,
          unit,
          amount: due,
          prices: rows.map(({ batch, version, total }) => ({ batch, version, total })),
        },
        notes: 'Counter',
      });
      await billDraft.discard();
      await draft.clear();
      reset();
    }, 'Bill parked');
  }
  function resume(row: Row, local = false) {
    return job.run(async () => {
      if (cart.items.length) throw Error('Park or clear the current bill first');
      if (!Array.isArray(row.cart_snapshot) || !row.cart_snapshot.length) throw Error('Invalid parked cart');
      const next = [];
      for (const item of row.cart_snapshot) {
        if (!/^[a-f0-9-]{36}$/i.test(item.medicine) || !Number.isSafeInteger(item.qty) || item.qty <= 0)
          throw Error('Open this bill on the original terminal');
        const product = await read('/inventory/medicines/' + item.medicine);
        const batch = (product.medicine_batches || product.batches)?.find((b: Row) => b.id === item.batch);
        if (
          !batch ||
          batch.is_recalled ||
          batch.is_disposed ||
          batch.cold_hold ||
          !batch.expiry_date ||
          Number(batch.quantity_remaining) < item.qty ||
          String(batch.expiry_date).slice(0, 10) < new Date(Date.now() + 19800000).toISOString().slice(0, 10)
        )
          throw Error('Stock changed. Review this batch before rebuilding the bill.');
        next.push(toLine(product, batch, item.qty));
      }
      if (local) {
        if (next.some((i) => i.product.prescriptionRequired))
          throw Error('Prescription required. Rebuild this bill.');
        draft.restored();
      } else await api.post('/pos/parked/' + row.id + '/resume', {});
      useBill.setState({
        items: next,
        checkout: null,
        customerId: row.customer_id || null,
        paymentMode: 'cash',
      });
      if (!local)
        quote.restore(row.totals_snapshot.prices, Number(row.totals_snapshot.amount), row.cart_snapshot);
      changeUnit(row.totals_snapshot.unit === '%' ? '%' : '₹');
      off(canDiscount ? String(row.totals_snapshot.discount || '') : '');
      showShelf(false);
    }, 'Bill resumed. Verify refreshed prices.');
  }
  function toLine(p: Row, b: Row, qty: number) {
    const h1 = p.is_schedule_h1 || p.schedule_classification === 'SCHEDULE_H1';
    return {
      product: {
        id: p.id,
        name: p.name,
        genericName: p.generic_name || '',
        manufacturer: p.manufacturer || '',
        schedule: h1 ? 'SCHEDULE_H1' : p.schedule_classification || '',
        prescriptionRequired: !!(h1 || p.prescription_required || p.is_prescription_required),
      },
      batchId: b.batch_id || b.id,
      batchNumber: b.batch_number,
      expiry: b.expiry || b.expiry_date,
      qty,
      packSize: b.pack != null ? Number(b.pack) : undefined,
      retailRate: b.retail_rate != null ? Number(b.retail_rate) : null,
      wholesaleRate: b.wholesale_rate != null ? Number(b.wholesale_rate) : null,
      wholesalePrice: b.wholesale != null ? Number(b.wholesale) : null,
      purchasePrice:
        b.purchase_price != null && Number(b.purchase_price) > 0
          ? Number(b.purchase_price)
          : b.purchase_rate != null && Number(b.purchase_rate) > 0
            ? Number(b.purchase_rate)
            : null,
      maxQty: Number(b.quantity_remaining),
      mrp: Number(b.mrp),
      discountPct: 0,
      gstRate: Number(p.gst_rate),
    };
  }
  function normalizeBatchRows(rawBatches: Row[] = []): SellableBatchOption[] {
    const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
    return rawBatches
      .filter(
        (b) =>
          !b.is_disposed &&
          !b.is_recalled &&
          !b.cold_hold &&
          Number(b.quantity_remaining ?? b.qty ?? 0) > 0 &&
          (!b.expiry_date || String(b.expiry_date).slice(0, 10) >= today),
      )
      .map((b) => ({
        id: String(b.id || b._local_id || b.batch_id),
        batchNumber: String(b.batch_number || ''),
        expiry: String(b.expiry_date || b.expiry || '').slice(0, 10),
        maxQty: Number(b.quantity_remaining ?? b.qty ?? 0),
        mrp: Number(b.sales_rate || b.mrp || 0),
        salesRate: b.sales_rate != null ? Number(b.sales_rate) : undefined,
        purchasePrice:
          b.purchase_price != null && Number(b.purchase_price) > 0
            ? Number(b.purchase_price)
            : b.purchase_rate != null && Number(b.purchase_rate) > 0
              ? Number(b.purchase_rate)
              : null,
        packSize: b.pack != null ? Number(b.pack) : undefined,
        retailRate: b.retail_rate != null ? Number(b.retail_rate) : null,
        wholesaleRate: b.wholesale_rate != null ? Number(b.wholesale_rate) : null,
        wholesale: b.wholesale != null ? Number(b.wholesale) : null,
      }))
      .sort((a, b) => a.expiry.localeCompare(b.expiry));
  }

  async function fetchSellableBatches(medicineId: string, cached?: SellableBatchOption[]) {
    if (cached && cached.length > 0) return cached;
    const details = await read('/inventory/medicines/' + medicineId);
    return normalizeBatchRows(details?.batches || details?.medicine_batches || []);
  }

  function barcode(value: string) {
    if (
      scanner ||
      clear ||
      shelf ||
      pnlOpen ||
      priceDrawerOpen ||
      stockDrawerOpen ||
      !!modeSwitchPrompt ||
      !!batchPicker ||
      document.querySelector('[aria-modal="true"]')
    )
      return;
    return job.run(async () => {
      const line = await read('/trade/scan', { code: value });
      const batches = await fetchSellableBatches(line.id).catch(() => []);
      const scannedBatchId = String(line.batch_id);
      const inScanned = cart.items.find((i) => i.batchId === scannedBatchId)?.qty || 0;
      if (inScanned < Number(line.quantity_remaining)) {
        cart.addItem({ ...toLine(line, line, 1), lineId: randomUUID(), batches });
        setSelectedLineKey(scannedBatchId);
        return;
      }
      const nextBatch = batches.find((b) => (cart.items.find((i) => i.batchId === b.id)?.qty || 0) < b.maxQty);
      if (!nextBatch) throw Error('Insufficient batch stock.');
      cart.addItem({
        ...toLine(line, { ...line, ...nextBatch, id: nextBatch.id, batch_number: nextBatch.batchNumber, expiry_date: nextBatch.expiry, quantity_remaining: nextBatch.maxQty }, 1),
        lineId: randomUUID(),
        batches,
      });
      setSelectedLineKey(nextBatch.id);
    });
  }
  const add = (r: SearchResult) =>
    job.run(async () => {
      if (!r.bestBatchId || r.totalStock < 1) throw Error('No sellable stock available.');
      let sellable = r.batches?.length
        ? normalizeBatchRows(r.batches as unknown as Row[])
        : [];
      if (!sellable.length && r.bestBatch) {
        sellable = normalizeBatchRows([r.bestBatch as unknown as Row]);
      }
      if (!sellable.length) {
        const details = await read('/inventory/medicines/' + r.product.id);
        sellable = normalizeBatchRows(details?.batches || details?.medicine_batches || []);
      }
      if (!sellable.length) throw Error('No sellable batch');
      const target = sellable.find((b) => (cart.items.find((i) => i.batchId === b.id)?.qty || 0) < b.maxQty);
      const totalAvail = sellable.reduce((s, b) => s + b.maxQty, 0);
      if (!target) {
        throw Error(
          `Only ${totalAvail} unit${totalAvail === 1 ? '' : 's'} available across ${sellable.length} batch${sellable.length === 1 ? '' : 'es'}.`,
        );
      }
      const p = r.product;
      cart.addItem({
        lineId: randomUUID(),
        product: {
          id: p.id,
          name: p.name,
          genericName: p.composition,
          manufacturer: p.manufacturer,
          prescriptionRequired: p.prescription_required,
          schedule: p.schedule_classification || '',
        },
        qty: 1,
        maxQty: target.maxQty,
        batchId: target.id,
        batchNumber: target.batchNumber,
        expiry: target.expiry,
        packSize: target.packSize,
        retailRate: target.retailRate,
        wholesaleRate: target.wholesaleRate,
        wholesalePrice: target.wholesale,
        purchasePrice: target.purchasePrice,
        mrp: Number(target.salesRate || target.mrp),
        discountPct: 0,
        gstRate: p.gst_rate,
        batches: sellable,
      });
      setSelectedLineKey(target.id);
    });

  function changeLineQty(item: CartItem, targetQty: number) {
    const key = item.cartKey ?? item.batchId;
    if (!Number.isInteger(targetQty) || targetQty < 1) return;
    setSelectedLineKey(key);
    if (rx || targetQty <= item.maxQty) {
      cart.updateQty(key, targetQty);
      return;
    }
    return job.run(async () => {
      const batches = await fetchSellableBatches(item.product.id, item.batches);
      const overflowNeeded = targetQty - item.maxQty;
      const otherInCart = (batchId: string) =>
        useBill
          .getState()
          .items.filter((x) => (x.cartKey ?? x.batchId) !== key && x.batchId === batchId)
          .reduce((s, x) => s + x.qty, 0);
      const headroom = batches
        .filter((b) => b.id !== item.batchId)
        .map((b) => ({ ...b, maxQty: Math.max(0, b.maxQty - otherInCart(b.id)) }));
      const totalPossible = item.maxQty + headroom.reduce((s, b) => s + b.maxQty, 0);
      if (totalPossible < targetQty) {
        throw Error(
          `Only ${totalPossible} additional unit${totalPossible === 1 ? '' : 's'} available across eligible batches.`,
        );
      }
      const { allocations } = allocateMedicineAcrossBatches({
        batches: headroom,
        requestedQty: overflowNeeded,
        preferredBatchId: null,
      });
      const currentItems = [...useBill.getState().items];
      const nextItems: CartItem[] = [];
      for (const existing of currentItems) {
        if ((existing.cartKey ?? existing.batchId) === key) {
          nextItems.push({ ...existing, qty: existing.maxQty, batches });
        } else {
          nextItems.push(existing);
        }
      }
      for (const alloc of allocations) {
        const matchIdx = nextItems.findIndex((x) => x.batchId === alloc.id && x.product.id === item.product.id);
        if (matchIdx >= 0) {
          nextItems[matchIdx] = {
            ...nextItems[matchIdx],
            qty: nextItems[matchIdx].qty + alloc.qty,
            batches,
          };
        } else {
          nextItems.push({
            lineId: randomUUID(),
            product: item.product,
            batchId: alloc.id,
            batchNumber: alloc.batchNumber,
            expiry: alloc.expiry,
            qty: alloc.qty,
            maxQty: batches.find((b) => b.id === alloc.id)?.maxQty || alloc.maxQty,
            mrp: Number(alloc.salesRate || alloc.mrp),
            discountPct: item.discountPct,
            gstRate: item.gstRate,
            batches,
          });
        }
      }
      cart.setItems(nextItems);
    });
  }

  async function openBatchPicker(item: CartItem) {
    captureFocus();
    try {
      const options = await fetchSellableBatches(item.product.id, item.batches);
      setBatchPicker({ line: item, options });
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Unable to load batches.', 'error');
      restoreFocus();
    }
  }

  function switchLineBatch(item: CartItem, nextBatch: SellableBatchOption, allOptions: SellableBatchOption[]) {
    const key = item.cartKey ?? item.batchId;
    const otherQtyOnTarget = useBill
      .getState()
      .items.filter((x) => (x.cartKey ?? x.batchId) !== key && x.batchId === nextBatch.id)
      .reduce((s, x) => s + x.qty, 0);
    const avail = Math.max(0, nextBatch.maxQty - otherQtyOnTarget);
    if (avail < item.qty) {
      notify(`Batch ${nextBatch.batchNumber} has only ${avail} unit${avail === 1 ? '' : 's'} free.`, 'error');
      return;
    }
    const existingSameTarget = useBill
      .getState()
      .items.find((x) => (x.cartKey ?? x.batchId) !== key && x.batchId === nextBatch.id);
    if (existingSameTarget) {
      const merged = useBill
        .getState()
        .items.filter((x) => (x.cartKey ?? x.batchId) !== key)
        .map((x) =>
          (x.cartKey ?? x.batchId) === (existingSameTarget.cartKey ?? existingSameTarget.batchId)
            ? { ...x, qty: x.qty + item.qty, batches: allOptions }
            : x,
        );
      cart.setItems(merged);
    } else {
      cart.setItems(
        useBill.getState().items.map((x) =>
          (x.cartKey ?? x.batchId) === key
            ? {
                ...x,
                batchId: nextBatch.id,
                batchNumber: nextBatch.batchNumber,
                expiry: nextBatch.expiry,
                maxQty: nextBatch.maxQty,
                mrp: Number(nextBatch.salesRate || nextBatch.mrp),
                batches: allOptions,
              }
            : x,
        ),
      );
    }
    setSelectedLineKey(nextBatch.id);
    setBatchPicker(null);
    restoreFocus();
  }
  const stockProblem =
    !rx &&
    rows.some(
      (l) =>
        rows
          .filter((x) => x.batch === l.batch)
          .reduce((q, x) => q + (x.issuedQuantity ?? x.quantity), 0) > l.available,
    );
  const blocked = busyElsewhere
    ? 'Another bill is in payment. Return to Bill ' + (tabs.indexOf(ownerTab) + 1) + ' to finish.'
    : quote.blocked ||
      (stockProblem
        ? 'Stock changed. Check available units.'
        : !allow
          ? 'Your role cannot record sales.'
          : needsRx && !canDispense
            ? 'A pharmacist with dispensing permission must complete this sale.'
            : needsRx && !cart.customerId
              ? 'Choose the patient with the verified prescription.'
              : restricted.some((i) => (addresses[i.product.id] || '').trim().length < 5)
                ? 'Verify each Schedule H1 prescriber address.'
                : !items.length
                  ? ''
                  : !Number.isFinite(received) ||
                      received < 0 ||
                      !Number.isFinite(Number(discount)) ||
                      Number(discount) < 0
                    ? 'Enter valid amounts.'
                    : !credit && balance > 0
                      ? 'Short ' + money(balance)
                      : credit && (!cart.customerId || !customer.data)
                        ? 'Choose a saved customer for credit.'
                        : credit &&
                            limit > 0 &&
                            Number(customer.data?.outstanding_balance || 0) + balance > limit
                          ? 'This bill exceeds the customer credit limit.'
                          : '');
  const submit = (reserve = false) =>
    job.run(
      async () => {
        if (journal?.slot !== slot || journal.key || !user?.id) throw Error('Check the previous sale first.');
        if (!items.length) throw Error('Add a medicine before confirming.');
        if (blocked) throw Error(blocked);
        if (rx)
          checkVisitCart(
            await read('/medical/operations/visit-prescriptions/' + rx.id + '/bill'),
            rx,
            cart.items,
          );
        const payingUpi = mode === 'upi' || (credit && tender === 'upi' && received > 0);
        if (payingUpi && (!gateway.data || gateway.error))
          throw Error('Refresh payment settings before collecting UPI.');
        if (payingUpi && !gateway.data?.enabled && !vpa) {
          open('missing_config');
          return;
        }
        open('closed');
        const payload = buildCreateSalePayload({
          visit_prescription_id: rx?.id,
          customer_id: cart.customerId,
          pricing_mode: billPricingMode,
          ...(quote.allowLoss ? { allow_loss: true } : {}),
          discount: canDiscount ? billDiscountRupees : 0,
          payment_mode: mode,
          ...(credit && received > 0 ? { received_mode: tender } : {}),
          payment_status: credit ? 'credit' : 'paid',
          paid_amount: Math.min(received, due),
          items,
        });
        Object.assign(payload, {
          tab_id: tab,
          screen_id: screen.counter,
          approval_id: quote.approved,
          items,
          paid_amount: Math.min(received, due),
        });
        if (restricted.length)
          Object.assign(payload, {
            h1_addresses: Object.fromEntries(
              restricted.map((i) => [i.product.id, addresses[i.product.id].trim()]),
            ),
          });
        if (payingUpi && gateway.data?.enabled) {
          try {
            const prepared = await api.post('/sales', payload, {
              headers: { 'x-prepare-upi': '1', 'x-idempotency-key': randomUUID() },
            });
            await api.post('/counter/upi/' + prepared.data.data.id, { action: 'create' });
          } finally {
            await gateway.refetch();
          }
          return;
        }
        if (reserve || payingUpi || mode === 'card' || (credit && tender === 'card' && received > 0)) {
          try {
            await api.post('/sales', payload, {
              headers: { 'x-hold-payment': '1', 'x-idempotency-key': randomUUID() },
            });
          } finally {
            await gateway.refetch();
          }
          return;
        }
        const key = cart.checkoutKey(payload, randomUUID);
        try {
          await checkoutJournal(slot, null, key);
        } catch {
          retryLoad((v) => v + 1);
          throw Error('Could not reserve this checkout. Check other tabs and device storage.');
        }
        let id: string;
        try {
          if (useAuthStore.getState().user?.id !== user.id || useBill.getState().checkout?.key !== key)
            throw Error('The workspace changed.');
          const { data } = await api.post('/sales', payload, {
            headers: { 'x-idempotency-key': key },
            'axios-retry': { retries: 0 },
          });
          id = keyOf(data.data || {});
          if (!id) throw Error('Sale response incomplete.');
          await draft.clear();
          await checkoutJournal(slot, key, null);
        } catch (error) {
          // A rejected quote never created an invoice. Keep the cart for review.
          if (isAxiosError(error) && error.response?.data?.error?.code === 'BATCH_PRICE_CHANGED') {
            await checkoutJournal(slot, key, null);
            useBill.setState({ checkout: null });
            await quote.q.refetch();
          } else setJournal({ slot, key });
          throw error;
        }
        reset();
        if (mode === 'cash' && drawerConnected(drawerSlot))
          void pulseDrawer(drawerSlot).catch(() =>
            notify('Invoice saved. Check the drawer connection.', 'error'),
          );
        void read('/sales/' + id)
          .then(printBill)
          .catch(() => notify('Invoice saved. Reprint it from Billing.', 'error'));
      },
      reserve || mode === 'card' || mode === 'upi' || (credit && tender !== 'cash' && received > 0)
        ? undefined
        : 'Sale confirmed',
    );
  function requestModeSwitch(target: PricingMode, customerName?: string | null) {
    if (target === billPricingMode && !modeSwitchPrompt) return;
    if (!cart.items.length) {
      setBillPricingMode(target);
      return;
    }
    captureFocus();
    setModeSwitchPrompt({ target, customerName });
  }
  function applyModeSwitch(overwriteManual: boolean) {
    if (!modeSwitchPrompt) return;
    const { target } = modeSwitchPrompt;
    if (overwriteManual) {
      cart.setItems(
        cart.items.map((x) => ({
          ...x,
          customUnitPrice: null,
          customRatePaise: null,
        })),
      );
    }
    setBillPricingMode(target);
    quote.reset();
    setModeSwitchPrompt(null);
    restoreFocus();
  }
  function applyPnlLineEdit(
    key: string,
    patch: {
      customUnitPrice: number | null;
      customRatePaise: number | null;
      discountPct: number;
      freeQty: number;
      unitType: BillingUnitType;
    },
  ) {
    const targetItem = cart.items.find((x) => (x.cartKey ?? x.batchId) === key);
    if (!targetItem) return;
    const totalRequested = targetItem.qty + Math.max(0, patch.freeQty);
    const avail = Math.max(
      targetItem.maxQty,
      Number(rows.find((r) => r.batch === targetItem.batchId)?.available || targetItem.maxQty),
    );
    if (!rx && totalRequested > avail) {
      notify(
        `Paid + free outgoing (${totalRequested}) exceeds available batch stock (${avail}).`,
        'error',
      );
      return;
    }
    cart.setItems(
      cart.items.map((x) =>
        (x.cartKey ?? x.batchId) === key
          ? {
              ...x,
              customUnitPrice: patch.customUnitPrice,
              customRatePaise: patch.customRatePaise,
              discountPct: patch.discountPct,
              freeQty: patch.freeQty,
              unitType: patch.unitType,
            }
          : x,
      ),
    );
  }
  const appliedCustomerDefaultRef = useRef<string | null>(null);
  useEffect(() => {
    const cust = customer.data;
    if (!cust?.id || appliedCustomerDefaultRef.current === cust.id) return;
    appliedCustomerDefaultRef.current = cust.id;
    const defaultMode: PricingMode =
      String(cust.pricing_mode || 'RETAIL').toUpperCase() === 'WHOLESALE' ? 'WHOLESALE' : 'RETAIL';
    if (defaultMode !== billPricingMode && !restored?.totals_snapshot?.mode) {
      if (!cart.items.length) setBillPricingMode(defaultMode);
      else setModeSwitchPrompt({ target: defaultMode, customerName: cust.name });
    }
  }, [customer.data?.id]);
  const hits = term === search ? customers.data || [] : [];
  function chooseCustomer(r: Row) {
    const id = keyOf(r);
    appliedCustomerDefaultRef.current = id;
    cart.setCustomer(id);
    find('');
    highlight(0);
    const defaultMode: PricingMode =
      String(r.pricing_mode || 'RETAIL').toUpperCase() === 'WHOLESALE' ? 'WHOLESALE' : 'RETAIL';
    if (defaultMode !== billPricingMode) {
      requestModeSwitch(defaultMode, r.name);
    }
  }
  // A scanner can send Ctrl+Enter before the new quantity's quote arrives.
  // Discard that intent on any further edits, tab switch, error or delayed response.
  const intent = JSON.stringify([requested, cart.customerId, mode, tender, paid, addresses, quote.overrides]);
  const [waiting, setWaiting] = useState<string>();
  useEffect(() => {
    if (!waiting) return;
    if (!active || intent !== waiting || quote.q.error || hold || pending || job.pending) {
      setWaiting(undefined);
      return;
    }
    if (quote.q.data) {
      setWaiting(undefined);
      if (!blocked) void submit();
      return;
    }
    const timer = setTimeout(() => setWaiting(undefined), 2500);
    return () => clearTimeout(timer);
  }, [waiting, active, intent, quote.q.error, quote.q.data, hold, pending, job.pending, blocked]);
  useKeys((e) => {
    if (!active || hold || journal?.slot !== slot || journal.key || draft.saved) return;
    if (shelf && !job.pending && e.key === 'Enter' && parked.data?.length === 1 && !items.length) {
      e.preventDefault();
      void resume(parked.data[0]);
      return;
    }
    if (
      pending ||
      upi !== 'closed' ||
      clear ||
      scanner ||
      pnlOpen ||
      priceDrawerOpen ||
      stockDrawerOpen ||
      !!modeSwitchPrompt ||
      !!batchPicker ||
      document.querySelector('[aria-modal="true"]')
    )
      return;
    if (!rx && ['F2', 'F4', 'F6', 'F7', 'F8', 'F9'].includes(e.key)) {
      e.preventDefault();
      if (e.repeat || job.pending) return;
      if (e.key === 'F2')
        document.querySelector<HTMLInputElement>('[data-testid="medicine-search"]')?.focus();
      if (e.key === 'F4') void park();
      if (e.key === 'F6' && canDiscount && items.length > 0) {
        captureFocus();
        if (!selectedLineKey && cart.items[0]) {
          setSelectedLineKey(cart.items[0].cartKey ?? cart.items[0].batchId);
        }
        setPnlOpen(true);
      }
      if (e.key === 'F7') {
        captureFocus();
        if (items.length > 0 && canDiscount) {
          if (!selectedLineKey && cart.items[0]) {
            setSelectedLineKey(cart.items[0].cartKey ?? cart.items[0].batchId);
          }
          setPriceDrawerOpen(true);
        } else {
          showShelf(true);
        }
      }
      if (e.key === 'F8') cart.setPaymentMode('cash');
      if (e.key === 'F9') {
        if (canAdjustStock) {
          captureFocus();
          if (!selectedLineKey && cart.items[0]) {
            setSelectedLineKey(cart.items[0].cartKey ?? cart.items[0].batchId);
          }
          setStockDrawerOpen(true);
        } else {
          cart.setPaymentMode('upi');
        }
      }
      return;
    }
    if (e.ctrlKey && e.key === 'Enter') {
      e.preventDefault();
      if (!quote.q.data && quote.q.isFetching) setWaiting(intent);
      else void submit();
      return;
    }
    if ((e.target as HTMLElement)?.closest('[data-testid="customer-search"]')) {
      if (e.key === 'Escape') find('');
      if (!hits.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        highlight((customerIndex + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length);
      }
    }
  });
  if (!active) return null;
  if (journal?.slot !== slot || loadError)
    return (
      <Page title="Checking checkout">
        {loadError && (
          <Problem
            error="Checkout storage is unavailable. No sale was sent."
            retry={() => retryLoad((v) => v + 1)}
          />
        )}
      </Page>
    );
  const interrupted = journal.key;
  if (interrupted)
    return (
      <Page title="Check previous sale">
        <Panel>
          <T>
            Check whether the invoice was saved before taking payment again. An unfinished request will be
            cancelled.
          </T>
          <Problem error={job.error} />
          <Act
            label="Check previous sale"
            testID="recover-sale"
            busy={job.pending}
            onPress={() =>
              job.run(async () => {
                const {
                  data: { data },
                } = await api.post(
                  '/sales/recover',
                  {},
                  {
                    headers: { 'x-idempotency-key': interrupted },
                    'axios-retry': { retries: 0 },
                  },
                );
                if (data.status !== 'cancelled' && !(data.status === 'confirmed' && data.id))
                  throw Error('Could not verify the invoice. Check Billing.');
                if (data.status === 'confirmed' && !rx) await draft.clear();
                if ((await checkoutJournal(slot)) === interrupted)
                  await checkoutJournal(slot, interrupted, null);
                useBill.setState({ checkout: null });
                setJournal({ slot, key: null });
                if (data.status === 'confirmed') {
                  reset();
                  if (tabs.length === 1) router.replace(('/sales/' + data.id) as never);
                  notify('Invoice saved. No new payment was taken.');
                } else {
                  await gateway.refetch();
                  notify('No invoice was saved. Reconcile any money received before retrying.', 'info');
                }
              })
            }
          />
        </Panel>
      </Page>
    );
  const heldLines = gateway.data?.hold?.lines?.map((line: Row, k: number) => (
    <T key={k}>
      {line.quantity} × {line.name} · {money(line.total / 100)}
    </T>
  ));
  if (hold) {
    const saved = JSON.parse(hold.checkout),
      manual = saved.payment_mode === 'upi' || saved.received_mode === 'upi';
    const finish = () =>
      job.run(async () => {
        const key = randomUUID();
        await checkoutJournal(slot, null, key);
        try {
          const { data } = await api.post(
            '/sales',
            { ...saved, payment_hold: hold.id },
            { headers: { 'x-idempotency-key': key }, 'axios-retry': { retries: 0 } },
          );
          await draft.clear();
          await checkoutJournal(slot, key, null);
          reset();
          if (saved.payment_mode === 'cash' && drawerConnected(drawerSlot))
            void pulseDrawer(drawerSlot).catch(() => notify('Check drawer', 'error'));
          void read('/sales/' + data.data.id)
            .then(printBill)
            .catch(() => notify('Reprint from Billing', 'error'));
        } catch (e) {
          setJournal({ slot, key });
          throw e;
        } finally {
          await gateway.refetch();
        }
      }, 'Invoice saved');
    return (
      <Page title="Payment in progress">
        <Panel>
          <T bold size={24}>
            {money(saved.paid_amount)} · {String(saved.received_mode || saved.payment_mode).toUpperCase()}
          </T>
          <T>{saved.items.length} lines · Stock and prices reserved. Verify receipt before completing.</T>
          {heldLines}
          {manual && !hold.reviewer ? (
            <>
              {vpa ? (
                <Panel style={{ backgroundColor: 'white', alignItems: 'center' }}>
                  <QRCode
                    size={220}
                    value={buildUpiPaymentUri({ vpa, payeeName: name, amount: saved.paid_amount })}
                  />
                </Panel>
              ) : (
                <T>Check the store UPI address before accepting payment.</T>
              )}
              <PaymentReview id={hold.id} gateway={false} refresh={gateway.refetch} />
            </>
          ) : (
            <Line>
              <Act label="Complete invoice" onPress={finish} busy={job.pending} />
              {manual && hold.reviewer && (
                <PaymentReview id={hold.id} gateway={false} captured refresh={gateway.refetch} />
              )}
              {!manual && (
                <Act
                  label="Cancel unpaid request"
                  kind="outline"
                  onPress={() =>
                    job.run(async () => {
                      await api.post('/counter/payment-review', { id: hold.id, action: 'cancel' });
                      await gateway.refetch();
                    })
                  }
                />
              )}
            </Line>
          )}
          <Problem error={job.error} />
        </Panel>
      </Page>
    );
  }
  if (pending) {
    const saved = JSON.parse(pending.checkout);
    function checkPayment(action: string) {
      return job.run(async () => {
        try {
          const { data } = await api.post('/counter/upi/' + pending.id, { action });
          const checked = data.data.pending;
          if (!checked) {
            notify(
              action === 'cancel' ? 'Request closed.' : 'Provider confirmed a full refund. No invoice saved.',
              'info',
            );
            return;
          }
          if (!checked.payment_id) {
            if (action === 'check') notify('Waiting for captured payment.', 'info');
            return;
          }
          if (action !== 'check') {
            notify('Payment captured. Complete the invoice or reconcile with the provider.', 'info');
            return;
          }
          const key = randomUUID();
          await checkoutJournal(slot, null, key);
          let saleId: string;
          try {
            const result = await api.post(
              '/sales',
              { ...JSON.parse(checked.checkout), upi_id: checked.id },
              {
                headers: { 'x-idempotency-key': key },
                'axios-retry': { retries: 0 },
              },
            );
            saleId = keyOf(result.data.data || {});
            if (!saleId) throw Error('Sale response incomplete.');
            await draft.clear();
            await checkoutJournal(slot, key, null);
          } catch (error) {
            setJournal({ slot, key });
            throw error;
          }
          reset();
          if (tabs.length === 1) router.replace(('/sales/' + saleId) as never);
          else
            void read('/sales/' + saleId)
              .then(printBill)
              .catch(() => notify('Reprint from Billing', 'error'));
          notify('UPI verified and invoice saved.');
        } finally {
          await gateway.refetch();
        }
      });
    }
    return (
      <Page title="UPI payment">
        <Panel>
          <T bold size={24}>
            {money(pending.amount_paise / 100)}
          </T>
          <T>
            {saved.items.length} lines · Request {pending.id.slice(0, 8)}
          </T>
          {heldLines}
          {pending.payment_id ? (
            <T bold>Captured · {pending.payment_id}. Complete the saved invoice before collecting again.</T>
          ) : (
            pending.image_url && (
              <>
                <Image
                  source={{ uri: pending.image_url }}
                  style={{ height: 260, width: 260, alignSelf: 'center' }}
                  resizeMode="contain"
                  accessibilityLabel="UPI payment code"
                />
                <T>Expires {new Date(pending.expires_at).toLocaleTimeString()}</T>
              </>
            )
          )}
          <Problem error={job.error || gateway.error} />
          {job.error && (
            <PaymentReview
              id={pending.id}
              gateway
              captured={!!pending.payment_id}
              refresh={gateway.refetch}
            />
          )}
          <Line>
            <Act
              label={
                pending.payment_id ? 'Complete invoice' : pending.qr_id ? 'Check payment' : 'Generate QR'
              }
              busy={job.pending}
              onPress={() => checkPayment(pending.qr_id ? 'check' : 'create')}
            />
            {pending.payment_id && (
              <Act
                label="Check provider refund"
                kind="outline"
                disabled={job.pending}
                onPress={() => checkPayment('reconcile')}
              />
            )}
            {!pending.payment_id && (
              <Act
                label="Cancel unpaid request"
                kind="outline"
                disabled={job.pending}
                onPress={() => checkPayment('cancel')}
              />
            )}
          </Line>
        </Panel>
      </Page>
    );
  }
  if (draft.saved && !journal.key)
    return (
      <Page title="Unfinished cash bill">
        <Panel>
          <T bold>Walk-in draft on this device</T>
          <T>
            Only products and quantities were saved. Restore online to recheck batches and current prices.
            Review discounts before taking payment.
          </T>
          <Problem error={job.error} />
          <Line>
            <Act
              label="Restore draft"
              disabled={job.pending}
              onPress={() => {
                try {
                  void resume({ cart_snapshot: JSON.parse(draft.saved!), totals_snapshot: {} }, true);
                } catch {
                  notify('Draft unreadable. Discard it and rebuild the bill.', 'error');
                }
              }}
            />
            <Act
              label="Discard draft"
              kind="outline"
              disabled={job.pending}
              onPress={() => void draft.clear()}
            />
          </Line>
        </Panel>
      </Page>
    );
  const confirm = (
    <Act
      label={mode === 'card' ? 'Start card payment' : 'Confirm sale'}
      icon={Check}
      testID="confirm-sale"
      busy={job.pending}
      disabled={!!blocked || !items.length}
      onPress={() => submit()}
    />
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Page
        scrollRef={scrollRef}
        onScroll={(e) => {
          scrollYRef.current = e.nativeEvent.contentOffset.y;
        }}
      >
        {draft.tooLarge && (
          <T>Park this larger bill before leaving. Device recovery covers up to 16 lines.</T>
        )}
        {draft.failed && <T>Draft recovery unavailable. Park the bill before leaving.</T>}
        <View
          pointerEvents={job.pending ? 'none' : 'auto'}
          style={{
            flexDirection: small ? 'column' : 'row',
            gap: 16,
            alignItems: 'flex-start',
            width: '100%',
            maxWidth: 1600,
            alignSelf: 'center',
          }}
        >
          <Col style={small ? { width: '100%' } : grow}>
            {rx ? (
              <Panel>
                <T bold>
                  {rx.full_name} · {rx.patient_code} · {rx.visit_number}
                </T>
                <T>
                  {rx.doctor_name} · Last pickup {rx.deadline}
                </T>
                <T muted>
                  Check batches and reduce quantities for a partial pickup. Changing a batch resets
                  quantities.
                </T>
                {rx.lines
                  .filter((l: Row) => l.destination === 'HOME')
                  .map((l: Row) => (
                    <Col key={l.id}>
                      <T bold>
                        {l.name} · {l.remaining} {l.unit} remaining
                      </T>
                      {!l.max || !l.batches.length ? (
                        <T muted>Unavailable or held · excluded from bill</T>
                      ) : (
                        l.batches.length > 1 && (
                          <Line>
                            {l.batches.map((b: Row) => (
                              <Act
                                key={b.id}
                                compact
                                kind={(preferred[l.id] || l.batches[0].id) === b.id ? 'solid' : 'outline'}
                                label={b.batch_number + ' · ' + b.quantity_remaining + ' available'}
                                onPress={() => {
                                  const p = { ...preferred, [l.id]: b.id };
                                  prefer(p);
                                  useBill.setState({ items: visitCart(rx, p), checkout: null });
                                  pay('');
                                }}
                              />
                            ))}
                          </Line>
                        )
                      )}
                    </Col>
                  ))}
                <Act label="Return to pharmacy" kind="outline" onPress={() => router.back()} />
              </Panel>
            ) : (
              <Line style={{ alignItems: 'center', gap: 5 }}>
                <View style={grow}>
                  <MedicineSearch label="" key={seed} initial={code} sell onScan={barcode} onPick={add} />
                </View>
                <Act
                  icon={ScanBarcode}
                  label="Scan medicine barcode"
                  kind="outline"
                  only
                  onPress={() => {
                    captureFocus();
                    scan(true);
                  }}
                />
              </Line>
            )}
            {!rx && (
              <Line>
                <Act
                  compact
                  label="Park · F4"
                  disabled={!items.length || job.pending}
                  kind="outline"
                  onPress={park}
                />
                <Act
                  compact
                  label="Resume · F7"
                  disabled={!!items.length}
                  kind="outline"
                  onPress={() => {
                    captureFocus();
                    showShelf(true);
                  }}
                />
                <LostSale />
                {Platform.OS === 'web' && (
                  <Act
                    compact
                    label={connected ? 'Disconnect drawer' : 'Connect drawer'}
                    kind="quiet"
                    onPress={() => job.run(async () => connect(await toggleDrawer(drawerSlot)))}
                  />
                )}
                <T muted size={11}>
                  {canAdjustStock
                    ? 'F2 search · F6 P&L · F7 price · F8 cash · F9 stock'
                    : 'F2 search · F6 P&L · F8 cash · F9 UPI'}
                </T>
              </Line>
            )}
            <Panel style={{ padding: 0 }}>
              <Line
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  borderBottomWidth: 1,
                  borderColor: c.border,
                }}
              >
                <Col style={{ ...grow, gap: 2 }}>
                  <Line style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <T bold>Current bill</T>
                    {!rx && (
                      <Line style={{ gap: 4 }}>
                        <Act
                          compact
                          kind={billPricingMode === 'RETAIL' ? 'solid' : 'outline'}
                          label="Retail"
                          onPress={() => requestModeSwitch('RETAIL')}
                        />
                        <Act
                          compact
                          kind={billPricingMode === 'WHOLESALE' ? 'solid' : 'outline'}
                          label="Wholesale"
                          onPress={() => requestModeSwitch('WHOLESALE')}
                        />
                      </Line>
                    )}
                    {!rx && canDiscount && items.length > 0 && (
                      <Act
                        compact
                        kind="outline"
                        label="P&L · F6"
                        onPress={() => {
                          captureFocus();
                          if (!selectedLineKey && cart.items[0]) {
                            setSelectedLineKey(cart.items[0].cartKey ?? cart.items[0].batchId);
                          }
                          setPnlOpen(true);
                        }}
                      />
                    )}
                    {!rx && canDiscount && items.length > 0 && (
                      <Act
                        compact
                        kind="outline"
                        label="Price · F7"
                        onPress={() => {
                          captureFocus();
                          if (!selectedLineKey && cart.items[0]) {
                            setSelectedLineKey(cart.items[0].cartKey ?? cart.items[0].batchId);
                          }
                          setPriceDrawerOpen(true);
                        }}
                      />
                    )}
                    {!rx && canAdjustStock && (
                      <Act
                        compact
                        kind="outline"
                        label="Stock · F9"
                        onPress={() => {
                          captureFocus();
                          if (!selectedLineKey && cart.items[0]) {
                            setSelectedLineKey(cart.items[0].cartKey ?? cart.items[0].batchId);
                          }
                          setStockDrawerOpen(true);
                        }}
                      />
                    )}
                    {!rx && !!restored?.totals_snapshot?.rateFlaggedAt && (
                      <Badge tone="warning">Batch rates updated</Badge>
                    )}
                    {!rx && billDraft.status === 'saving' && <Badge tone="primary">Saving…</Badge>}
                    {!rx && billDraft.status === 'saved' && <Badge tone="success">Saved</Badge>}
                    {!rx && billDraft.status === 'error' && (
                      <Act compact kind="danger" label="Retry save" onPress={billDraft.retry} />
                    )}
                  </Line>
                  <T size={12} muted>
                    {items.length ? cart.getItemCount() + ' items' : 'Nothing added yet'}
                  </T>
                </Col>
                {close && !items.length && (
                  <Act label="Close empty tab" compact kind="quiet" onPress={close} />
                )}
                {screen.linked && items.length > 0 && (
                  <Act
                    compact
                    kind="outline"
                    label={preview ? 'Hide bill' : 'Show bill'}
                    disabled={!preview && !previewable}
                    onPress={() => {
                      if (preview) screen.clear();
                      setPreview(!preview);
                    }}
                  />
                )}
                {!!items.length && (
                  <Act
                    label="Clear bill"
                    icon={Trash2}
                    kind="quiet"
                    compact
                    onPress={() => {
                      captureFocus();
                      arm(true);
                    }}
                  />
                )}
              </Line>
              {cart.items.length === 0 ? (
                <Col style={{ alignItems: 'center', padding: 25, paddingBottom: 40, gap: 8 }}>
                  <View
                    style={{
                      backgroundColor: c.primaryLight,
                      borderRadius: 25,
                      padding: 14,
                      marginBottom: 8,
                    }}
                  >
                    <ShoppingCart size={20} color={c.primary} />
                  </View>
                  <T bold>
                    {rx ? 'No eligible medicines in this bill' : 'Scan a barcode or search to start'}
                  </T>
                  <T muted size={13} style={{ textAlign: 'center', maxWidth: 325 }}>
                    {rx
                      ? 'Return to the pharmacy to check stock and eligibility.'
                      : 'Enter adds the highlighted medicine. Ctrl+Enter confirms the sale.'}
                  </T>
                </Col>
              ) : (
                cart.items.map((i, k) => {
                  const rowKey = i.cartKey ?? i.batchId;
                  const rowSelected = selectedLineKey === rowKey;
                  return (
                  <Line
                    key={rowKey}
                    style={{
                      paddingHorizontal: 14,
                      paddingBottom: 12,
                      paddingVertical: 9,
                      borderTopWidth: 1,
                      borderColor: c.border,
                      borderLeftWidth: rowSelected ? 3 : 0,
                      borderLeftColor: rowSelected ? c.primary : 'transparent',
                    }}
                  >
                    <Col style={{ ...grow, minWidth: 130, gap: 3 }}>
                      <T bold>{i.product.name}</T>
                      {!rx &&
                        packs.data
                          ?.filter((p) => p.id === i.product.id && p.strip_size > 1)
                          .map((p) => (
                            <Line key={p.id}>
                              {i.qty !== p.strip_size && (
                                <Act
                                  compact
                                  label="1 strip"
                                  kind="soft"
                                  onPress={() => void changeLineQty(i, p.strip_size)}
                                />
                              )}
                              {[p.strip_size, ...(p.box_strips > 1 ? [p.strip_size * p.box_strips] : [])].map(
                                (size, idx) => (
                                  <Act
                                    compact
                                    key={size}
                                    label={'+ ' + (idx ? 'box' : 'strip') + ' (' + size + ')'}
                                    kind="outline"
                                    onPress={() => void changeLineQty(i, i.qty + size)}
                                  />
                                ),
                              )}
                            </Line>
                          ))}
                      <Line style={{ gap: 6, alignItems: 'center' }}>
                        <T size={11} muted>
                          {i.batchNumber} · {i.expiry} · {i.gstRate}% GST
                        </T>
                        {!rx && (
                          <Act
                            compact
                            kind="quiet"
                            label="Switch batch"
                            onPress={() => void openBatchPicker(i)}
                          />
                        )}
                      </Line>
                      <T size={12}>
                        MRP {money(rows[k] ? rows[k].list / 100 / i.qty : i.mrp)} each ·{' '}
                        {rx ? i.maxQty : (rows[k]?.available ?? i.maxQty)} available
                      </T>
                      {rows[k] && (
                        <>
                          <T size={12} bold color={rows[k].blocked ? c.warning : c.primary}>
                            {rows[k].override && !quote.approved ? 'Wholesale requested' : rows[k].mode}
                            {rows[k].blocked ? ' · Below cost' : ''}
                            {rows[k].wholesale ? ' · ' + money(rows[k].wholesale / 100) + ' / strip' : ''}
                          </T>
                          <Line style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            {!!i.freeQty && <Badge tone="primary">+{i.freeQty} free</Badge>}
                            {!!i.discountPct && <Badge>-{i.discountPct}%</Badge>}
                            {i.customUnitPrice != null && (
                              <Badge tone="primary">Rate {money(i.customUnitPrice)}</Badge>
                            )}
                            {canDiscount && rows[k].costAvailable === false && (
                              <Badge>Cost unavailable</Badge>
                            )}
                            {canDiscount &&
                              rows[k].costAvailable !== false &&
                              rows[k].profit != null &&
                              rows[k].profit < 0 && (
                                <Badge tone="danger">
                                  Loss {money(Math.round(Math.abs(rows[k].profit) / Math.max(1, i.qty)) / 100)}
                                  /unit · Loss {money(Math.abs(rows[k].profit) / 100)}
                                </Badge>
                              )}
                            {canDiscount &&
                              rows[k].costAvailable !== false &&
                              rows[k].belowFloor &&
                              !(rows[k].profit != null && rows[k].profit < 0) && (
                                <Badge tone="warning">
                                  Below floor {money((rows[k].belowFloorPaise || 0) / 100)}
                                </Badge>
                              )}
                            {canDiscount && rows[k].costAvailable !== false && rows[k].profit === 0 && (
                              <Badge>Break-even</Badge>
                            )}
                          </Line>
                          {canDiscount && rows[k].profit != null && (
                            <T size={12}>
                              {rows[k].estimated ? 'Estimated' : 'FIFO'} cost {money(rows[k].cost / 100)} ·
                              Profit {money(rows[k].profit / 100)} ·{' '}
                              {rows[k].margin != null ? rows[k].margin + '%' : 'Margin unavailable'}
                            </T>
                          )}
                          <Line style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            {!!rows[k].wholesale &&
                              (rows[k].override ||
                                rows[k].automatic > Math.round((i.qty * rows[k].wholesale) / rows[k].pack)) && (
                                <Act
                                  kind="quiet"
                                  compact
                                  label={rows[k].override ? 'Use automatic price' : 'Request wholesale'}
                                  onPress={() => quote.switchRate(i.batchId)}
                                />
                              )}
                            {canDiscount && (
                              <Act
                                kind="quiet"
                                compact
                                label="P&L"
                                onPress={() => {
                                  captureFocus();
                                  setSelectedLineKey(rowKey);
                                  setPnlOpen(true);
                                }}
                              />
                            )}
                          </Line>
                        </>
                      )}
                    </Col>
                    <Line>
                      <Act
                        compact
                        only
                        label="Decrease"
                        icon={Minus}
                        kind="outline"
                        onPress={() => {
                          setSelectedLineKey(rowKey);
                          if (i.qty === 1) cart.removeItem(rowKey);
                          else cart.updateQty(rowKey, i.qty - 1);
                        }}
                      />
                      <Field
                        label=""
                        style={{ width: 58 }}
                        number
                        value={String(i.qty)}
                        onFocus={() => setSelectedLineKey(rowKey)}
                        onChange={(v) => {
                          const parsedQty = Math.floor(Number(v) || 0);
                          if (parsedQty >= 1) void changeLineQty(i, parsedQty);
                        }}
                      />
                      <Act
                        compact
                        only
                        label="Increase"
                        icon={Plus}
                        kind="outline"
                        onPress={() => void changeLineQty(i, i.qty + 1)}
                      />
                    </Line>
                    <T bold>{rows[k] ? money(rows[k].total / 100) : '…'}</T>
                    <Act
                      label="Remove"
                      icon={X}
                      only
                      compact
                      kind="quiet"
                      onPress={() => cart.removeItem(rowKey)}
                    />
                  </Line>
                  );
                })
              )}
            </Panel>
          </Col>
          <Panel style={small ? { width: '100%' } : { width: Math.min(398, width * 0.25), minWidth: 325 }}>
            <T muted bold size={12}>
              Customer
            </T>
            {cart.customerId ? (
              <>
                <T>
                  {customer.data?.name} · {customer.data?.phone}
                </T>
                <T muted size={12}>
                  Due {money(customer.data?.outstanding_balance)} · Limit {money(limit)}
                </T>
                <Problem error={customer.error} retry={customer.refetch} />
                {!rx && <Act label="Remove customer" kind="quiet" onPress={() => cart.setCustomer(null)} />}
              </>
            ) : (
              <>
                <Field
                  testID="customer-search"
                  label=""
                  placeholder="Phone or name, optional"
                  value={search}
                  onChange={(v) => {
                    find(v);
                    highlight(0);
                  }}
                  onSubmitEditing={() => {
                    if (hits[customerIndex]) chooseCustomer(hits[customerIndex]);
                  }}
                />
                <Problem error={customers.error} />
                {hits.map((r, i) => (
                  <Act
                    key={keyOf(r)}
                    label={r.name + ' · ' + r.phone}
                    kind={customerIndex === i ? 'soft' : 'outline'}
                    onPress={() => chooseCustomer(r)}
                  />
                ))}
                <T size={12} muted>
                  {customers.isFetching
                    ? 'Searching…'
                    : term.trim().length >= 2 && !hits.length
                      ? 'No matching customers'
                      : 'Walk-in if you leave this empty. Credit needs a saved customer.'}
                </T>
              </>
            )}
            <Line>
              <T muted style={grow}>
                Subtotal
              </T>
              <T>{money(base)}</T>
            </Line>
            {restricted.map(({ product }) => (
              <Field
                key={product.id}
                label={'Prescriber address · ' + product.name}
                maxLength={500}
                value={addresses[product.id] || ''}
                onChange={(v) => setAddresses({ ...addresses, [product.id]: v })}
              />
            ))}
            {quote.panel}
            {saving > 0 && (
              <Line>
                <T style={grow}>Savings</T>
                <T bold color={c.success}>
                  {money(saving)}
                </T>
              </Line>
            )}
            {canDiscount && rows.length > 0 && (() => {
              const allUnavail = rows.every((l) => l.costAvailable === false);
              if (allUnavail) {
                return (
                  <T size={12} muted>
                    Cost unavailable · {rows.length} line{rows.length === 1 ? '' : 's'}
                  </T>
                );
              }
              const profitSum =
                quote.summary?.billProfitPaise ?? rows.reduce((s, l) => s + (l.profit || 0), 0);
              const netSum = rows.reduce((s, l) => s + (l.net || 0), 0);
              const allCosted =
                quote.summary?.allCosted ??
                rows.every((l) => l.costAvailable !== false && l.cost != null);
              const lossCount =
                quote.summary?.lossLineCount ??
                rows.filter((l) => l.costAvailable !== false && l.profit != null && l.profit < 0).length;
              const belowFloorCount =
                quote.summary?.belowFloorCount ?? rows.filter((l) => l.belowFloor).length;
              const unavailCount =
                quote.summary?.costUnavailableCount ??
                rows.filter((l) => l.costAvailable === false).length;
              return (
                <Line style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <T size={12}>
                    Bill profit {money(profitSum / 100)}
                    {allCosted && netSum > 0 ? ' · ' + round((profitSum * 100) / netSum) + '% margin' : ''}
                  </T>
                  {lossCount > 0 && (
                    <Badge tone="danger">
                      {lossCount} loss-making {lossCount === 1 ? 'line' : 'lines'}
                    </Badge>
                  )}
                  {belowFloorCount > 0 && <Badge tone="warning">{belowFloorCount} below floor</Badge>}
                  {unavailCount > 0 && <Badge>{unavailCount} cost unavailable</Badge>}
                </Line>
              );
            })()}
            {canDiscount && (
              <Line>
                <T muted>Discount</T>
                <Act
                  label={unit}
                  compact
                  kind="soft"
                  onPress={() => {
                    changeUnit(unit === '₹' ? '%' : '₹');
                    off('');
                  }}
                />
                <View style={grow} />
                <Field
                  label=""
                  accessibilityLabel="Bill discount"
                  style={{ width: 92 }}
                  number
                  value={discount}
                  onChange={off}
                  placeholder="0"
                  textAlign="right"
                />
              </Line>
            )}
            <Line>
              <T muted style={grow}>
                GST included
              </T>
              <T>{money(gst)}</T>
            </Line>
            <Col style={{ backgroundColor: c.primaryLight, padding: 12, gap: 0, borderRadius: 14 }}>
              <T muted size={11} bold>
                TOTAL
              </T>
              <T size={29} bold color={c.primary}>
                {money(due)}
              </T>
            </Col>
            <Line
              style={{ backgroundColor: subtle, borderRadius: 14, gap: 3, padding: 4, flexWrap: 'nowrap' }}
            >
              {(
                [
                  ['cash', 'Cash', Banknote],
                  ['upi', 'UPI', Smartphone],
                  ['card', 'Card', CreditCard],
                  ['credit', 'Credit', Wallet],
                ] as const
              ).map(([id, label, Icon]) => {
                const chosen = mode === id,
                  fg = chosen ? c.text.inverse : muted;
                return (
                  <Pressable
                    key={id}
                    accessibilityRole="radio"
                    accessibilityLabel={label}
                    accessibilityState={{ checked: chosen }}
                    style={{
                      ...grow,
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: 48,
                      gap: 4,
                      borderRadius: 10,
                      backgroundColor: chosen ? c.primary : 'transparent',
                    }}
                    onPress={() => {
                      if (mode !== id) {
                        pay('');
                        cart.setPaymentMode(id);
                      }
                    }}
                  >
                    <Icon size={16} color={fg} />
                    <T size={12} bold color={fg}>
                      {label}
                    </T>
                  </Pressable>
                );
              })}
            </Line>
            <Line style={{ backgroundColor: subtle, borderRadius: 12, padding: 8, gap: 5 }}>
              <T muted bold size={13} style={grow}>
                {credit ? 'Received now' : 'Amount received'}
              </T>
              <T muted>₹</T>
              <Field
                label=""
                accessibilityLabel={credit ? 'Received now' : 'Amount received'}
                textAlign="right"
                style={{ width: 110 }}
                number
                placeholder={credit ? '0.00' : due.toFixed(2)}
                value={paid}
                onChange={pay}
              />
            </Line>
            <T muted size={12}>
              {credit
                ? 'Leave this blank to put the whole bill on credit.'
                : 'Leave this blank to collect the full bill.'}
            </T>
            {credit && received > 0 && (
              <Line>
                <T muted>Received by</T>
                {(['cash', 'upi', 'card'] as const).map((value) => (
                  <Act
                    key={value}
                    compact
                    label={value.toUpperCase()}
                    kind={value === tender ? 'solid' : 'outline'}
                    onPress={() => setTender(value)}
                  />
                ))}
              </Line>
            )}
            {mode === 'cash' && due > 0 && (
              <Line>
                {Array.from(new Set([due, ...[10, 50, 100, 500].map((x) => Math.ceil(due / x) * x)]))
                  .slice(0, 4)
                  .map((n) => (
                    <Act key={n} label={'₹' + n} compact kind="outline" onPress={() => pay(String(n))} />
                  ))}
              </Line>
            )}
            {credit && balance > 0 && (
              <T bold color={c.warning}>
                Balance due {money(balance)}
              </T>
            )}
            {mode === 'cash' && received > due && (
              <T bold color={c.success}>
                Change {money(received - due)}
              </T>
            )}
            {(mode === 'upi' || (credit && tender === 'upi')) &&
              (gateway.error ? (
                <Problem error={gateway.error} retry={gateway.refetch} />
              ) : (
                <T muted>
                  {!gateway.data
                    ? 'Checking store payment settings…'
                    : gateway.data.enabled
                      ? 'Store QR · Provider verification required'
                      : 'Manual UPI · Verify the credit in the store account.'}
                </T>
              ))}
            <Problem error={job.error || blocked} />
            {mode === 'cash' && !!items.length && (
              <Act
                compact
                label="Start cash payment"
                kind="outline"
                disabled={!!blocked || job.pending}
                onPress={() => submit(true)}
              />
            )}
            {!phone && (
              <>
                {confirm}
                {Platform.OS === 'web' && (
                  <T muted size={12} style={{ textAlign: 'center' }}>
                    Ctrl+Enter confirms from anywhere on this page
                  </T>
                )}
              </>
            )}
          </Panel>
        </View>
        <Dialog
          title="Clear current bill?"
          open={clear}
          close={() => {
            arm(false);
            restoreFocus();
          }}
        >
          <Act label="Clear all items" kind="danger" onPress={reset} />
        </Dialog>
        <Dialog
          title={batchPicker ? `Choose batch · ${batchPicker.line.product.name}` : 'Choose batch'}
          open={!!batchPicker}
          close={() => {
            setBatchPicker(null);
            restoreFocus();
          }}
        >
          {batchPicker && (
            <Col style={{ gap: 8 }}>
              <T size={12} muted>
                Select a batch for {batchPicker.line.qty} unit{batchPicker.line.qty === 1 ? '' : 's'} (FEFO
                ordered earliest expiry first).
              </T>
              {batchPicker.options.map((opt) => {
                const current = opt.id === batchPicker.line.batchId;
                return (
                  <Panel
                    key={opt.id}
                    style={{
                      padding: 12,
                      borderColor: current ? c.primary : c.border,
                      backgroundColor: current ? c.primaryLight : c.surface,
                    }}
                  >
                    <Line style={{ justifyContent: 'space-between' }}>
                      <Col style={{ ...grow, gap: 2 }}>
                        <T bold>
                          {opt.batchNumber} {current ? '· Current' : ''}
                        </T>
                        <T size={12} muted>
                          Exp {opt.expiry} · {opt.maxQty} available · MRP {money(opt.mrp)}
                        </T>
                      </Col>
                      <Act
                        compact
                        kind={current ? 'solid' : 'outline'}
                        label={current ? 'Selected' : 'Use batch'}
                        disabled={current}
                        onPress={() => switchLineBatch(batchPicker.line, opt, batchPicker.options)}
                      />
                    </Line>
                  </Panel>
                );
              })}
            </Col>
          )}
        </Dialog>
        <Dialog
          title="Parked bills"
          open={shelf}
          close={() => {
            showShelf(false);
            restoreFocus();
          }}
        >
          <Problem error={job.error || parked.error} />
          {parked.data?.map((r) => (
            <Act
              key={r.id}
              label={'Resume ' + r.park_token + ' · ' + money(r.totals_snapshot.amount)}
              disabled={job.pending || !!items.length}
              onPress={() => resume(r)}
            />
          ))}
          {parked.data?.length === 0 && <T>No parked bills</T>}
        </Dialog>
        <Dialog
          title="Scan barcode"
          open={scanner}
          close={() => {
            scan(false);
            restoreFocus();
          }}
        >
          {scanner && (
            <Scanner
              onScan={(data) => {
                scan(false);
                restoreFocus();
                void barcode(data);
              }}
            />
          )}
        </Dialog>
        <ProfitLossDialog
          open={pnlOpen}
          close={() => {
            setPnlOpen(false);
            restoreFocus();
          }}
          items={cart.items}
          quoteRows={rows}
          selectedKey={selectedLineKey}
          onSelectKey={setSelectedLineKey}
          billDiscountRupees={canDiscount ? billDiscountRupees : 0}
          pricingMode={billPricingMode}
          hasBlockedLoss={rows.some((l) => l.blocked)}
          needsLossApproval={quote.needsLossApproval}
          onApproveLoss={() => {
            setPnlOpen(false);
            quote.openLossApproval();
          }}
          onApplyLine={applyPnlLineEdit}
        />
        <PricingModeSwitchDialog
          open={!!modeSwitchPrompt}
          close={() => {
            setModeSwitchPrompt(null);
            restoreFocus();
          }}
          currentMode={billPricingMode}
          targetMode={modeSwitchPrompt?.target || 'RETAIL'}
          customerName={modeSwitchPrompt?.customerName}
          items={cart.items}
          onConfirm={applyModeSwitch}
        />
        <BatchPriceDrawer
          open={priceDrawerOpen}
          close={() => {
            setPriceDrawerOpen(false);
            restoreFocus();
          }}
          draftId={tab}
          item={
            cart.items.find((x) => (x.cartKey ?? x.batchId) === selectedLineKey) ||
            cart.items[0] ||
            null
          }
          pricingMode={billPricingMode}
          onApplyThisBillOnly={(key, unitPrice) => {
            cart.setItems(
              cart.items.map((x) =>
                (x.cartKey ?? x.batchId) === key
                  ? { ...x, customUnitPrice: unitPrice, customRatePaise: null }
                  : x,
              ),
            );
            notify('Applied override to this bill only.');
          }}
          onSavedBatchRates={({
            key,
            batchId,
            updateCurrentLine,
            retailUnitPrice,
            wholesaleUnitPrice,
            packSize,
            flaggedCount,
          }) => {
            cart.setItems(
              cart.items.map((x) => {
                if (x.batchId !== batchId) return x;
                const isTarget = (x.cartKey ?? x.batchId) === key;
                const nextRate =
                  billPricingMode === 'WHOLESALE'
                    ? (wholesaleUnitPrice ?? retailUnitPrice)
                    : retailUnitPrice;
                return {
                  ...x,
                  packSize,
                  retailRate: retailUnitPrice != null ? retailUnitPrice * packSize : x.retailRate,
                  wholesaleRate:
                    wholesaleUnitPrice != null ? wholesaleUnitPrice * packSize : x.wholesaleRate,
                  ...(isTarget && updateCurrentLine && nextRate != null
                    ? { customUnitPrice: Number(nextRate.toFixed(2)), customRatePaise: null }
                    : {}),
                };
              }),
            );
            notify(
              flaggedCount > 0
                ? `Saved batch rates (${flaggedCount} other open draft${flaggedCount === 1 ? '' : 's'} flagged).`
                : 'Saved batch rates.',
            );
          }}
        />
        <StockAdjustDrawer
          open={stockDrawerOpen}
          close={() => {
            setStockDrawerOpen(false);
            restoreFocus();
          }}
          items={cart.items}
          selectedKey={selectedLineKey}
          onAdjusted={({ batchId, newQty }) => {
            cart.setItems(
              cart.items.map((x) => (x.batchId === batchId ? { ...x, maxQty: newQty } : x)),
            );
          }}
        />
        <UpiPaymentSheet
          state={upi}
          shopName={name}
          upiId={vpa}
          amount={due}
          qrValue={buildUpiPaymentUri({ vpa, payeeName: name, amount: due })}
          isConfirming={job.pending}
          onClose={() => open('closed')}
          onConfirmPayment={() => submit()}
        />
      </Page>
      {phone && !!items.length && (
        <Line
          style={{
            borderWidth: 1,
            borderColor: c.border,
            borderRadius: 15,
            marginHorizontal: 12,
            marginBottom: 6,
            padding: 8,
            backgroundColor: c.surface,
            flexWrap: 'nowrap',
          }}
        >
          <Col style={{ ...grow, gap: 0, paddingLeft: 6 }}>
            <T muted size={11} lines={2}>
              {blocked || 'Total'}
            </T>
            <T color={c.primary} bold size={18}>
              {money(due)}
            </T>
          </Col>
          {confirm}
        </Line>
      )}
    </View>
  );
}
