import { randomUUID } from 'expo-crypto';
import { useShopAction, useWork } from '@/workspace/work/context';
import { useAuthStore } from '@/stores/authStore';
import { useView } from '@/workspace/session';
import { checkoutJournal } from '@/lib/checkoutJournal';
import {visitCart,checkVisitCart} from '@/stores/visitBill';
import {useResource} from '@/workspace/owner/api';
import { router,useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View, Pressable, Platform } from 'react-native';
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
import { useCartStore,createCartStore, type PaymentMode } from '@/stores/cartStore';
import { type SearchResult } from '@/hooks/useProductSearch';
import { resolveBatchFromMedicineDetail } from '@/services/productLookupService';
import { buildCreateSalePayload, saleLinePaise } from '@/api/sales';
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
  const {visitRx}=useLocalSearchParams<{visitRx?:string}>();
  const branch=useWork().active?.branch_id;
  const user=useAuthStore(s=>s.user?.id);
  const query=useResource('/medical/operations/visit-prescriptions/'+visitRx+'/bill',{scope:branch},!!visitRx);
  if(visitRx&&(!query.data||query.error))return <Page title="Visit bill"><T>{query.error?'This prescription cannot be loaded.':'Loading prescription…'}</T><Problem error={query.error} retry={query.refetch}/><Act label="Back to pharmacy" onPress={()=>router.back()}/></Page>;
  return <Sale key={[user,branch,visitRx].join(':')} initial={visitRx?query.data:undefined}/>;
}
function Sale({initial}:{initial?:Row}){
  // Snapshot a linked bill in its own store so the regular counter cart stays intact.
  const [rx]=useState(initial);
  const [preferred,prefer]=useState<Record<string,string>>({});
  const [useBill]=useState(()=>{
    if(!rx)return useCartStore;
    const store=createCartStore();
    store.setState({customerId:rx.customer?.id,items:visitCart(rx)});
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
  const slot = ['checkout', user?.id, clinic, branch].join('.');
  const [journal, setJournal] = useState<{ slot: string; key: string | null }>();
  const [loadError, setLoadError] = useState(false);
  const [reload, retryLoad] = useState(0);
  useEffect(() => {
    let active = true;
    setLoadError(false);
    checkoutJournal(slot).then(
      (key) => { if (active) setJournal({ slot, key }); },
      () => { if (active) setLoadError(true); },
    );
    return () => { active = false; };
  }, [slot, reload]);
  const [tender, setTender] = useState<'cash' | 'upi' | 'card'>('cash');
  const needsRx = cart.items.some(i => i.product.prescriptionRequired);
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
  const base = cart.getSubtotal(),
    pct = !canDiscount ? 0 : Math.min(100, Math.max(0, (Number(discount) || 0) * (unit === '₹' && base ? 100 / base : 1)));
  const items = cart.items.map((i) => ({
    ...i.allocation,
    medicine_id: i.product.id,
    batch_id: i.batchId,
    quantity: i.qty,
    mrp: i.mrp,
    gst_rate: i.gstRate,
    discount_pct: pct,
  }));
  const gst =
    items.reduce(
      (a, i) => a + saleLinePaise(i) - Math.round((saleLinePaise(i) * 100) / (100 + i.gst_rate)),
      0,
    ) / 100;
  const due = items.reduce((a, i) => a + saleLinePaise(i), 0) / 100;
  const mode = cart.paymentMode,
    credit = mode === 'credit',
    received = paid.trim() ? Number(paid) : credit ? 0 : due,
    balance = Math.max(0, round(due - received)),
    limit = Number(customer.data?.credit_limit || 0);
  const reset = () => {
    cart.clearCart();
    if(rx)router.replace('/work/pharmacy' as never);
    setTender('cash');
    off('');
    pay('');
    find('');
    setCode('');
    arm(false);
    refresh((x) => x + 1);
  };
  const add = (r: SearchResult) =>
    job.run(async () => {
      if (!r.bestBatchId || r.totalStock < 1) throw Error('No sellable stock available.');
      const b =
        r.bestBatch ||
        resolveBatchFromMedicineDetail(
          (await read('/inventory/medicines/' + r.product.id)).medicine_batches || [],
          r.bestBatchId,
        );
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
  const blocked = !allow
    ? 'Your role cannot record sales.'
    : needsRx && !canDispense ? 'A pharmacist with dispensing permission must complete this sale.'
    : needsRx && !cart.customerId ? 'Choose the patient with the verified prescription.'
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
            : credit && limit > 0 && Number(customer.data?.outstanding_balance || 0) + balance > limit
              ? 'This bill exceeds the customer credit limit.'
              : '';
  const submit = (verified = false) =>
    job.run(
      async () => {
        if (journal?.slot !== slot || journal.key || !user?.id) throw Error('Check the previous sale first.');
        if (!items.length) throw Error('Add a medicine before confirming.');
        if (blocked) throw Error(blocked);
        if(rx)checkVisitCart(await read('/medical/operations/visit-prescriptions/'+rx.id+'/bill'),rx,cart.items);
        if (mode === 'upi' && !verified) {
          open(vpa ? 'qr' : 'missing_config');
          return;
        }
        open('closed');
        const payload = buildCreateSalePayload({
          visit_prescription_id:rx?.id,
          customer_id: cart.customerId,
          discount: 0,
          payment_mode: mode,
          ...(credit && received > 0 ? { received_mode: tender } : {}),
          payment_status: credit ? 'credit' : 'paid',
          paid_amount: Math.min(received, due),
          items,
        });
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
          await checkoutJournal(slot, key, null);
        } catch (error) {
          setJournal({ slot, key });
          throw error;
        }
        reset();
        void read('/sales/' + id)
          .then(printBill)
          .catch(() => notify('Invoice saved. Reprint it from Billing.', 'error'));
      },
      mode === 'upi' && !verified ? undefined : 'Sale confirmed',
    );
  const hits = term === search ? customers.data || [] : [];
  function chooseCustomer(r: Row) {
    cart.setCustomer(keyOf(r));
    find('');
    highlight(0);
  }
  useKeys((e) => {
    if (journal?.slot !== slot || journal.key) return;
    if (upi !== 'closed' || clear || scanner || document.querySelector('[aria-modal="true"]')) return;
    if (e.ctrlKey && e.key === 'Enter') {
      e.preventDefault();
      void submit();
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
  if (journal?.slot !== slot || loadError) return (
    <Page title="Checking checkout">
      {loadError && <Problem error="Checkout storage is unavailable. No sale was sent."
        retry={() => retryLoad((v) => v + 1)} />}
    </Page>
  );
  const interrupted = journal.key;
  if (interrupted) return (
    <Page title="Check previous sale">
      <Panel>
        <T>Check whether the invoice was saved before taking payment again. An unfinished request will be cancelled.</T>
        <Problem error={job.error} />
        <Act label="Check previous sale" testID="recover-sale" busy={job.pending} onPress={() => job.run(async () => {
          const { data: { data } } = await api.post('/sales/recover', {}, {
            headers: { 'x-idempotency-key': interrupted },
            'axios-retry': { retries: 0 },
          });
          if (data.status !== 'cancelled' && !(data.status === 'confirmed' && data.id))
            throw Error('Could not verify the invoice. Check Billing.');
          if (await checkoutJournal(slot) === interrupted) await checkoutJournal(slot, interrupted, null);
          useBill.setState({ checkout: null });
          setJournal({ slot, key: null });
          if (data.status === 'confirmed') {
            reset();
            router.replace(('/sales/' + data.id) as never);
            notify('Invoice saved. No new payment was taken.');
          } else {
            notify('No invoice was saved. Reconcile any money received before retrying.', 'info');
          }
        })} />
      </Panel>
    </Page>
  );
  const confirm = (
    <Act
      label="Confirm sale"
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
            {rx?<Panel>
              <T bold>{rx.full_name} · {rx.patient_code} · {rx.visit_number}</T>
              <T>{rx.doctor_name} · Last pickup {rx.deadline}</T>
              <T muted>Check batches and reduce quantities for a partial pickup. Changing a batch resets quantities.</T>
              {rx.lines.filter((l:Row)=>l.destination==='HOME').map((l:Row)=><Col key={l.id}>
                <T bold>{l.name} · {l.remaining} {l.unit} remaining</T>
                {!l.max||!l.batches.length?<T muted>Unavailable or held · excluded from bill</T>:l.batches.length>1&&<Line>{l.batches.map((b:Row)=><Act key={b.id} compact kind={(preferred[l.id]||l.batches[0].id)===b.id?'solid':'outline'} label={b.batch_number+' · '+b.quantity_remaining+' available'} onPress={()=>{
                const p={...preferred,[l.id]:b.id};prefer(p);useBill.setState({items:visitCart(rx,p),checkout:null});pay('');
                }}/>)}</Line>}
              </Col>)}
              <Act label="Return to pharmacy" kind="outline" onPress={()=>router.back()}/>
            </Panel>:<Line style={{ flexWrap: 'nowrap', alignItems: 'flex-start', gap: 5 }}>
              <View style={grow}>
                <MedicineSearch label="" key={seed} initial={code} sell onPick={add} />
              </View>
              <Act
                icon={ScanBarcode}
                label="Scan medicine barcode"
                kind="outline"
                only
                onPress={() => scan(true)}
              />
            </Line>}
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
                  <T bold>{rx?'No eligible medicines in this bill':'Scan a barcode or search to start'}</T>
                  <T muted size={13} style={{ textAlign: 'center', maxWidth: 325 }}>
                    {rx?'Return to the pharmacy to check stock and eligibility.':'Enter adds the highlighted medicine. Ctrl+Enter confirms the sale.'}
                  </T>
                </Col>
              ) : (
                cart.items.map((i) => (
                  <Line
                    key={i.cartKey??i.batchId}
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
                      <T size={11} muted>
                        {i.batchNumber} · {i.expiry} · {i.gstRate}% GST
                      </T>
                      <T size={12}>
                        {money(i.mrp)} each · {i.maxQty} available
                      </T>
                    </Col>
                    <Line>
                      <Act
                        compact
                        only
                        label="Decrease"
                        icon={Minus}
                        kind="outline"
                        onPress={() =>
                          i.qty === 1 ? cart.removeItem(i.cartKey??i.batchId) : cart.updateQty(i.cartKey??i.batchId, i.qty - 1)
                        }
                      />
                      <Field
                        label=""
                        style={{ width: 58 }}
                        number
                        value={String(i.qty)}
                        onChange={(v) => cart.updateQty(i.cartKey??i.batchId, Math.max(1, Math.floor(Number(v) || 1)))}
                      />
                      <Act
                        compact
                        only
                        label="Increase"
                        icon={Plus}
                        kind="outline"
                        onPress={() => cart.updateQty(i.cartKey??i.batchId, i.qty + 1)}
                      />
                    </Line>
                    <T bold>{money(i.qty * i.mrp)}</T>
                    <Act
                      label="Remove"
                      icon={X}
                      only
                      compact
                      kind="quiet"
                      onPress={() => cart.removeItem(i.cartKey??i.batchId)}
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
                {!rx&&<Act label="Remove customer" kind="quiet" onPress={() => cart.setCustomer(null)} />}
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
                {(['cash', 'upi', 'card'] as const).map(value =>
                  <Act key={value} compact label={value.toUpperCase()} kind={value === tender ? 'solid' : 'outline'}
                    onPress={() => setTender(value)} />)}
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
            <Problem error={job.error || blocked} />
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
        <Dialog title="Scan barcode" open={scanner} close={() => scan(false)}>
          {scanner && (
            <Scanner
              onScan={(data) => {
                scan(false);
                setCode(data);
                refresh((x) => x + 1);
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
          onConfirmPayment={() => submit(true)}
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
