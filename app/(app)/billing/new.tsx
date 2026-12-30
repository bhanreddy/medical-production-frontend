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
import { checkoutJournal } from '@/lib/checkoutJournal';
import { visitCart, checkVisitCart } from '@/stores/visitBill';
import { useResource } from '@/workspace/owner/api';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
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
import { useCartStore, createCartStore, type PaymentMode } from '@/stores/cartStore';
import { type SearchResult } from '@/hooks/useProductSearch';
import { resolveBatchFromMedicineDetail } from '@/services/productLookupService';
import { buildCreateSalePayload } from '@/api/sales';
import { buildUpiPaymentUri } from '@/lib/upiPaymentUri';
import { UpiPaymentSheet, type UpiModalState } from '@/components/pos/UpiPaymentSheet';
import { Page, T, Col, Line, Panel, Act, Field, Dialog, Problem, useSpace, grow } from '@/workspace/ui';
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
function Bills({ initial }: { initial?: Row }) {
  const user = useAuthStore((s) => s.user),
    branch = useWork().active?.branch_id;
  const registry = ['bills', user?.id, branch, initial?.id || 'counter'].join('.');
  const [tabs, setTabs] = useState<string[]>([]),
    [index, select] = useState(0);
  const screen = useScreen();
  useEffect(() => {
    let live = true;
    void checkoutJournal(registry)
      .then(async (saved) => {
        if (!live) return;
        if (saved) {
          setTabs(JSON.parse(saved));
          return;
        }
        const first = [randomUUID()];
        try {
          await checkoutJournal(registry, null, JSON.stringify(first));
          if (live) setTabs(first);
        } catch {
          const next = await checkoutJournal(registry);
          if (live) setTabs(next ? JSON.parse(next) : first);
        }
      })
      .catch(() => {
        if (live) setTabs([randomUUID()]);
      });
    return () => {
      live = false;
    };
  }, [registry]);
  const change = (i: number) => {
    if (index !== i) screen.clear();
    select(i);
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ alignItems: 'center', gap: 6 }}
        >
          {tabs.map((id, i) => (
            <Act
              key={id}
              compact
              kind={index === i ? 'solid' : 'outline'}
              label={(initial && i === 0 ? 'Rx bill ' : 'Bill ') + (i + 1)}
              onPress={() => change(i)}
            />
          ))}
          <Act
            label="+ New bill"
            compact
            disabled={!tabs.length}
            kind="soft"
            onPress={() => {
              const next = [...tabs, randomUUID()];
              void checkoutJournal(registry, JSON.stringify(tabs), JSON.stringify(next))
                .then(() => {
                  setTabs(next);
                  change(next.length - 1);
                })
                .catch(() => notify('Bill tabs changed. Reopen the counter.', 'error'));
            }}
          />
          {screen.panel}
        </ScrollView>
      </View>
      {tabs.map((id, i) => (
        <Sale
          key={id}
          initial={i === 0 ? initial : undefined}
          active={index === i}
          tab={id}
          first={i === 0}
          tabs={tabs}
          screen={screen}
          close={
            i > 0 && i === tabs.length - 1
              ? () => {
                  const next = tabs.slice(0, -1);
                  void checkoutJournal(registry, JSON.stringify(tabs), JSON.stringify(next))
                    .then(() => {
                      setTabs(next);
                      change(i - 1);
                    })
                    .catch(() => notify('Check other tabs', 'error'));
                }
              : undefined
          }
        />
      ))}
    </View>
  );
}
function Sale({
  initial,
  active,
  tab,
  first,
  tabs,
  screen,
  close,
}: {
  initial?: Row;
  active: boolean;
  tab: string;
  first: boolean;
  tabs: string[];
  screen: Screen;
  close?: () => void;
}) {
  // Snapshot a linked bill in its own store so the regular counter cart stays intact.
  const [rx] = useState(initial);
  const [preferred, prefer] = useState<Record<string, string>>({});
  const [useBill] = useState(() => {
    if (!rx) return first ? useCartStore : createCartStore();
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
  const [tender, setTender] = useState<'cash' | 'upi' | 'card'>('cash');
  const [addresses, setAddresses] = useState<Record<string, string>>({});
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
    [discount, off] = useState(''),
    [unit, changeUnit] = useState('₹'),
    [paid, pay] = useState(''),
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
  const listBase = cart.getSubtotal(),
    pct = !canDiscount
      ? 0
      : Math.min(100, Math.max(0, (Number(discount) || 0) * (unit === '₹' && listBase ? 100 / listBase : 1)));
  const requested = cart.items.map((i) => ({
    ...i.allocation,
    medicine_id: i.product.id,
    batch_id: i.batchId,
    quantity: i.qty,
    mrp: i.mrp,
    gst_rate: i.gstRate,
    discount_pct: pct,
  }));
  const quote = useBillQuote(
    { tab_id: tab, customer_id: cart.customerId, visit_prescription_id: rx?.id, items: requested },
    active && allow && !hold && !pending,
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
    if (!active || !preview || pending || hold) return;
    if (!quote.q.data || !previewable) {
      screen.clear();
      return;
    }
    void screen.preview(quote.q.data).catch(() => setPreview(false));
  }, [preview, quote.q.data, previewable, active, hold, pending]);
  const mode = cart.paymentMode,
    credit = mode === 'credit',
    received = paid.trim() ? Number(paid) : credit ? 0 : due,
    balance = Math.max(0, round(due - received)),
    limit = Number(customer.data?.credit_limit || 0);
  const reset = () => {
    setPreview(false);
    screen.clear();
    quote.reset();
    setAddresses({});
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
      maxQty: Number(b.quantity_remaining),
      mrp: Number(b.mrp),
      discountPct: 0,
      gstRate: Number(p.gst_rate),
    };
  }
  function barcode(value: string) {
    return job.run(async () => {
      const line = await read('/trade/scan', { code: value });
      if ((cart.items.find((i) => i.batchId === line.batch_id)?.qty || 0) >= Number(line.quantity_remaining))
        throw Error('Insufficient batch stock.');
      cart.addItem(toLine(line, line, 1));
    });
  }
  const add = (r: SearchResult) =>
    job.run(async () => {
      if (!r.bestBatchId || r.totalStock < 1) throw Error('No sellable stock available.');
      const details = r.bestBatch ? undefined : await read('/inventory/medicines/' + r.product.id);
      const b =
        r.bestBatch ||
        resolveBatchFromMedicineDetail(details?.batches || details?.medicine_batches || [], r.bestBatchId);
      if (!b) throw Error('No sellable batch');
      const id = b.id || b._local_id || r.bestBatchId,
        maxQty = Number(b.quantity_remaining),
        p = r.product;
      if ((cart.items.find((i) => i.batchId === id)?.qty || 0) >= maxQty)
        throw Error('Only ' + maxQty + ' left in this batch.');
      cart.addItem({
        product: {
          id: p.id,
          name: p.name,
          genericName: p.composition,
          manufacturer: p.manufacturer,
          prescriptionRequired: p.prescription_required,
          schedule: p.schedule_classification || '',
        },
        qty: 1,
        maxQty,
        batchId: id,
        batchNumber: b.batch_number,
        expiry: b.expiry_date,
        mrp: Number(b.sales_rate || b.mrp),
        discountPct: 0,
        gstRate: p.gst_rate,
      });
    });
  const stockProblem =
    !rx &&
    rows.some(
      (l) => rows.filter((x) => x.batch === l.batch).reduce((q, x) => q + x.quantity, 0) > l.available,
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
          discount: 0,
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
  const hits = term === search ? customers.data || [] : [];
  function chooseCustomer(r: Row) {
    cart.setCustomer(keyOf(r));
    find('');
    highlight(0);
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
    if (pending || upi !== 'closed' || clear || scanner || document.querySelector('[aria-modal="true"]'))
      return;
    if (!rx && ['F2', 'F4', 'F7', 'F8', 'F9'].includes(e.key)) {
      e.preventDefault();
      if (e.repeat || job.pending) return;
      if (e.key === 'F2')
        document.querySelector<HTMLInputElement>('[data-testid="medicine-search"]')?.focus();
      if (e.key === 'F4') void park();
      if (e.key === 'F7') showShelf(true);
      if (e.key === 'F8') cart.setPaymentMode('cash');
      if (e.key === 'F9') cart.setPaymentMode('upi');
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
      <Page>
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
              <Line style={{ flexWrap: 'nowrap', alignItems: 'flex-start', gap: 5 }}>
                <View style={grow}>
                  <MedicineSearch label="" key={seed} initial={code} sell onScan={barcode} onPick={add} />
                </View>
                <Act
                  icon={ScanBarcode}
                  label="Scan medicine barcode"
                  kind="outline"
                  only
                  onPress={() => scan(true)}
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
                  onPress={() => showShelf(true)}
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
                  F2 search · F8 cash · F9 UPI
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
                  <T bold>Current bill</T>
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
                  <Act label="Clear bill" icon={Trash2} kind="quiet" compact onPress={() => arm(true)} />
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
                cart.items.map((i, k) => (
                  <Line
                    key={i.cartKey ?? i.batchId}
                    style={{
                      paddingHorizontal: 14,
                      paddingBottom: 12,
                      paddingVertical: 9,
                      borderTopWidth: 1,
                      borderColor: c.border,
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
                                  disabled={i.maxQty < p.strip_size}
                                  onPress={() => cart.updateQty(i.batchId, p.strip_size)}
                                />
                              )}
                              {[p.strip_size, ...(p.box_strips > 1 ? [p.strip_size * p.box_strips] : [])].map(
                                (size, k) => (
                                  <Act
                                    compact
                                    key={size}
                                    label={'+ ' + (k ? 'box' : 'strip') + ' (' + size + ')'}
                                    kind="outline"
                                    disabled={i.qty + size > i.maxQty}
                                    onPress={() => cart.updateQty(i.batchId, i.qty + size)}
                                  />
                                ),
                              )}
                            </Line>
                          ))}
                      <T size={11} muted>
                        {i.batchNumber} · {i.expiry} · {i.gstRate}% GST
                      </T>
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
                          {canDiscount && rows[k].profit != null && (
                            <T size={12}>
                              {rows[k].estimated ? 'Estimated' : 'FIFO'} cost {money(rows[k].cost / 100)} ·
                              Profit {money(rows[k].profit / 100)} · {rows[k].margin}%
                            </T>
                          )}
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
                        onPress={() =>
                          i.qty === 1
                            ? cart.removeItem(i.cartKey ?? i.batchId)
                            : cart.updateQty(i.cartKey ?? i.batchId, i.qty - 1)
                        }
                      />
                      <Field
                        label=""
                        style={{ width: 58 }}
                        number
                        value={String(i.qty)}
                        onChange={(v) =>
                          cart.updateQty(i.cartKey ?? i.batchId, Math.max(1, Math.floor(Number(v) || 1)))
                        }
                      />
                      <Act
                        compact
                        only
                        label="Increase"
                        icon={Plus}
                        kind="outline"
                        onPress={() => cart.updateQty(i.cartKey ?? i.batchId, i.qty + 1)}
                      />
                    </Line>
                    <T bold>{rows[k] ? money(rows[k].total / 100) : '…'}</T>
                    <Act
                      label="Remove"
                      icon={X}
                      only
                      compact
                      kind="quiet"
                      onPress={() => cart.removeItem(i.cartKey ?? i.batchId)}
                    />
                  </Line>
                ))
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
            {canDiscount && rows.length > 0 && rows.every((l) => l.cost != null) && (
              <T size={12}>
                Gross profit {money(rows.reduce((s, l) => s + l.profit, 0) / 100)} ·{' '}
                {round(
                  (rows.reduce((s, l) => s + l.profit, 0) * 100) / (rows.reduce((s, l) => s + l.net, 0) || 1),
                )}
                % margin
              </T>
            )}
            {canDiscount && (!rows.some((l) => l.wholesale) || !!discount) && (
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
        <Dialog title="Clear current bill?" open={clear} close={() => arm(false)}>
          <Act label="Clear all items" kind="danger" onPress={reset} />
        </Dialog>
        <Dialog title="Parked bills" open={shelf} close={() => showShelf(false)}>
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
        <Dialog title="Scan barcode" open={scanner} close={() => scan(false)}>
          {scanner && (
            <Scanner
              onScan={(data) => {
                scan(false);
                void barcode(data);
              }}
            />
          )}
        </Dialog>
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
