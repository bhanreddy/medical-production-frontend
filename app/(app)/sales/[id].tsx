import {useGet,type Row} from '@/workspace/data';
import { Field, Tabs } from '@/workspace/ui';
import { randomUUID } from 'expo-crypto';
import { useShopAction } from '@/workspace/work/context';
import { AppText as Text } from '@/components/ui/AppText';
import { WorkspaceHeader, WorkspaceCard } from '@/components/ui/Workspace';
import { ResponsiveGrid } from '@/components/ui/ResponsiveGrid';
import { useState, useRef } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { TouchableOpacity, ScrollView } from 'react-native-gesture-handler';
import { useLocalSearchParams, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';

import { useTheme } from '@/hooks/useTheme';
import { useSale, useInvoice, useCreateReturn } from '@/hooks/useSales';
import { formatCurrency, formatDateTime } from '@/utils/format';
import { printReceiptHtml } from '@/utils/printReceipt';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { useUIStore } from '@/stores/uiStore';


export default function SaleDetailScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const addToast = useUIStore(s => s.addToast);

  const { data: sale, isLoading } = useSale(id as string);
  const { data: invoiceData, isLoading: isLoadingInvoice, refetch: refetchInvoice } = useInvoice(id as string);
  const packs=useGet<Row[]>('/trade/packs');
  const createReturn = useCreateReturn();
  const canApprove = useShopAction('medical.approve');

  const [refundMode,setRefundMode]=useState('Cash');
  const [condition, setCondition] = useState('Quarantine');
  const [reference,setReference] = useState('');
  const [reason,setReason] = useState('');
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({});
  const returnRequest = useRef<{ body: string; key: string } | null>(null);
  const returnSheetRef = useRef<GorhomBottomSheet>(null);

  const handlePrint = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      let html = invoiceData?.html;
      if (!html?.trim()) {
        const refreshed = await refetchInvoice();
        html = refreshed.data?.html;
      }
      await printReceiptHtml(html);
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to print invoice', 'error');
    }
  };

  const handleIncrementReturn = (itemId: string, maxQty: number) => {
    Haptics.selectionAsync();
    setReturnQtys(prev => ({
      ...prev,
      [itemId]: Math.min((prev[itemId] || 0) + 1, maxQty)
    }));
  };

  const handleDecrementReturn = (itemId: string) => {
    Haptics.selectionAsync();
    setReturnQtys(prev => ({
      ...prev,
      [itemId]: Math.max((prev[itemId] || 0) - 1, 0)
    }));
  };

  const refundValue = (sale?.items || []).reduce((sum,item) => {
    const qty = returnQtys[item.saleItemId] || 0;
    if (!qty || !item.quantity) return sum;
    const returned = item.quantity - item.returnableQuantity;
    const amount = item.refundablePaise ?? Math.round(item.total * 100);
    const boundary = (units:number) => Math.round(amount * units / item.quantity);
    return sum + boundary(returned + qty) - boundary(returned);
  },0);
  const expectedPayout = Math.max(0, refundValue - Math.round((sale?.balanceDue || 0) * 100));
  const processReturn = () => {
    const items = Object.entries(returnQtys)
      .filter(([_, qty]) => qty > 0)
      .map(([saleItemId, quantity]) => ({ saleItemId, quantity, reason: reason.trim() || condition, disposition: condition.toUpperCase() }));

    if (items.length === 0) {
      addToast('Select items to return', 'error');
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const refundReference = refundMode === 'Cash' ? undefined : reference.trim() || undefined;
    const body = JSON.stringify([id,items,refundMode,refundReference,expectedPayout]);
    if (returnRequest.current?.body !== body) returnRequest.current = { body,key:randomUUID() };
    createReturn.mutate({ saleId: id as string, refundMode:refundMode.toLowerCase(),refundReference,expectedPayout,items, requestId:returnRequest.current.key }, {
      onSuccess: () => {
        returnSheetRef.current?.collapse();
        if (router.canGoBack()) {
          router.back();
        } else {
          router.navigate('/(app)/sales');
        }
      }
    });
  };

  if (isLoading || !sale) {
    return (
      <View style={[styles.loadingCenter, { backgroundColor: theme.colors.background }]}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  const isReturn = sale.isReturn;
  const available = sale.items.filter(item => item.saleItemId && item.returnableQuantity > 0);

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
       <WorkspaceHeader title="Sale receipt" subtitle="Invoice details and payments" safeArea onBack={() => router.canGoBack() ? router.back() : router.navigate("/(app)/sales")} />

       <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}>
          <ResponsiveGrid>
          <View>
          {/* Invoice Header */}
          <WorkspaceCard style={[styles.card, { backgroundColor: theme.colors.surface, ...theme.shadow.card }]}>
             <View style={styles.rowBetween}>
               <View>
                 <Text style={{ fontFamily: theme.typography.family.bold, fontSize: 22, color: theme.colors.text.primary }}>
                   {sale.invoiceNumber}
                 </Text>
                 <Text style={{ color: theme.colors.text.secondary, fontSize: 13, marginTop: 4 }}>
                   {formatDateTime(sale.createdAt)}
                 </Text>
               </View>
               <View style={[styles.strongBadge, { backgroundColor: isReturn ? theme.colors.dangerLight : theme.colors.successLight }]}>
                 <Text style={{ color: isReturn ? theme.colors.danger : theme.colors.success, fontFamily: theme.typography.family.bold }}>
                   {sale.paymentStatus || 'Paid'}
                 </Text>
               </View>
             </View>
             <View style={styles.divider} />
             <Text style={{ color: theme.colors.text.secondary, fontSize: 13 }}>
               Billed to: <Text style={{ color: theme.colors.text.primary, fontFamily: theme.typography.family.medium }}>{sale.customerName || 'Walk-in'}</Text>
             </Text>
          </WorkspaceCard>

          {/* Items */}
          <Text style={styles.sectionTitle}>Itemized Details</Text>
          <WorkspaceCard style={[styles.card, { backgroundColor: theme.colors.surface, ...theme.shadow.card, paddingVertical: 8 }]}>
             {sale.items.map((item, idx) => (
                <View key={`${item.saleItemId}-${idx}`} style={[styles.itemRow, idx !== sale.items.length - 1 && styles.borderBottom]}>
                   <View style={styles.rowBetween}>
                     <Text style={{ fontFamily: theme.typography.family.semiBold, fontSize: 15, color: theme.colors.text.primary, flex: 1 }}>{item.medicineName}</Text>
                     <Text style={{ fontFamily: theme.typography.family.bold, fontSize: 15, color: theme.colors.text.primary }}>{formatCurrency(item.total)}</Text>
                   </View>
                   <Text style={{ color: theme.colors.text.secondary, fontSize: 12, marginTop: 2 }}>
                     {item.quantity} × {formatCurrency(item.mrp)} {item.discount > 0 ? `(-${item.discount}% disc)` : ''}
                   </Text>
                   {item.gstRate > 0 && (
                     <Text style={{ color: theme.colors.text.tertiary, fontSize: 11, marginTop: 2 }}>Inc. GST @ {item.gstRate}%</Text>
                   )}
                </View>
             ))}
          </WorkspaceCard>

          </View>
          <View>
          {/* Totals */}
          <WorkspaceCard style={[styles.card, { backgroundColor: theme.colors.surface, ...theme.shadow.card }]}>
             <View style={styles.totalRow}>
                <Text style={{ color: theme.colors.text.secondary }}>Subtotal</Text>
                <Text style={{ color: theme.colors.text.primary, fontFamily: theme.typography.family.medium }}>{formatCurrency(sale.subtotal)}</Text>
             </View>
             <View style={styles.totalRow}>
                <Text style={{ color: theme.colors.text.secondary }}>Discount</Text>
                <Text style={{ color: theme.colors.success, fontFamily: theme.typography.family.medium }}>-{formatCurrency(sale.discount)}</Text>
             </View>
             <View style={styles.totalRow}>
                <Text style={{ color: theme.colors.text.secondary }}>GST Total</Text>
                <Text style={{ color: theme.colors.text.primary, fontFamily: theme.typography.family.medium }}>{formatCurrency(sale.gstTotal || 0)}</Text>
             </View>
             <View style={styles.divider} />
             <View style={styles.totalRow}>
                <Text style={{ color: theme.colors.text.primary, fontFamily: theme.typography.family.bold, fontSize: 16 }}>Net Total</Text>
                <Text style={{ color: theme.colors.primary, fontFamily: theme.typography.family.bold, fontSize: 22 }}>{formatCurrency(sale.grandTotal)}</Text>
             </View>
          </WorkspaceCard>

          {/* Payment Info */}
          <WorkspaceCard style={[styles.card, { backgroundColor: theme.colors.surface, ...theme.shadow.card }]}>
             <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                <Ionicons name="wallet-outline" size={20} color={theme.colors.text.secondary} />
                <Text style={{ color: theme.colors.text.primary, fontFamily: theme.typography.family.medium, marginLeft: 8 }}>Payment Info</Text>
             </View>
             <View style={styles.rowBetween}>
                <View style={[styles.modeBadge, { backgroundColor: theme.colors.background }]}>
                   <Text style={{ color: theme.colors.text.primary, fontFamily: theme.typography.family.medium }}>{sale.paymentMode || 'Cash'}</Text>
                </View>
                <Text style={{ color: theme.colors.text.primary, fontFamily: theme.typography.family.semiBold, fontSize: 16 }}>
                  {isReturn ? 'Refunded' : 'Paid'} {formatCurrency(sale.paidAmount)}
                  {sale.balanceDue > 0 && ' · Balance ' + formatCurrency(sale.balanceDue)}
                </Text>
             </View>
          </WorkspaceCard>
          </View>
          </ResponsiveGrid>
       </ScrollView>

       {/* Sticky Actions */}
       <View style={[styles.actionsFooter, { backgroundColor: theme.colors.surface, borderTopColor: theme.colors.border, paddingBottom: insets.bottom || 16 }]}>
          {canApprove && !isReturn && available.length > 0 && <TouchableOpacity style={[styles.actionBtnOutline, { borderColor: theme.colors.danger }]} onPress={() => returnSheetRef.current?.expand()}>
            <Ionicons name="return-down-back" size={18} color={theme.colors.danger} />
            <Text style={{ color: theme.colors.danger, fontFamily: theme.typography.family.semiBold, marginLeft: 6 }}>Return Items</Text>
          </TouchableOpacity>}
          <TouchableOpacity 
            style={[styles.actionBtnSolid, { backgroundColor: theme.colors.primary, opacity: isLoadingInvoice ? 0.7 : 1 }]} 
            onPress={handlePrint}
            disabled={isLoadingInvoice}
          >
            {isLoadingInvoice ? <ActivityIndicator color={theme.colors.text.inverse} /> : (
              <>
               <Ionicons name="print-outline" size={18} color={theme.colors.text.inverse} />
               <Text style={{ color: theme.colors.text.inverse, fontFamily: theme.typography.family.semiBold, marginLeft: 6 }}>Print Invoice</Text>
              </>
            )}
          </TouchableOpacity>
       </View>

       {/* Return Bottom Sheet */}
       <BottomSheet ref={returnSheetRef} snapPoints={['70%']} title="Process Return">
         <ScrollView style={{ padding: 16 }}>
            <Text style={{ color: theme.colors.text.secondary, marginBottom: 16 }}>Select the quantities of items the customer is returning.</Text>
            
            {available.map((item, idx) => (
              <View key={`ret-${item.saleItemId}-${idx}`} style={[styles.returnItemRow, { borderBottomColor: theme.colors.border }]}>
                 <View style={{ flex: 1 }}>
                   <Text style={{ color: theme.colors.text.primary, fontFamily: theme.typography.family.medium }}>{item.medicineName}</Text>
                   <Text style={{ color: theme.colors.text.secondary, fontSize: 12 }}>{item.batchNumber} · Max return {item.returnableQuantity}</Text>
                 </View>
                 <View style={[styles.stepper, { borderColor: theme.colors.border }]}>
                   {packs.data?.filter(p=>p.id===item.medicineId&&p.strip_size>1).map(p=><View key={p.id}>{[p.strip_size,...(p.box_strips>1?[p.strip_size*p.box_strips]:[])].map((size,i)=><TouchableOpacity key={size} disabled={(returnQtys[item.saleItemId]||0)+size>item.returnableQuantity} onPress={()=>setReturnQtys(prev=>({...prev,[item.saleItemId]:(prev[item.saleItemId]||0)+size}))}><Text>+ {i?'box':'strip'} ({size})</Text></TouchableOpacity>)}</View>)}
                   <TouchableOpacity accessibilityLabel="Decrease return quantity" style={styles.stepBtn} onPress={() => handleDecrementReturn(item.saleItemId)}>
                     <Ionicons name="remove" size={18} color={theme.colors.text.primary} />
                   </TouchableOpacity>
                   <Text style={{ fontSize: 16, fontFamily: theme.typography.family.semiBold, marginHorizontal: 12 }}>
                     {returnQtys[item.saleItemId] || 0}
                   </Text>
                   <TouchableOpacity accessibilityLabel="Increase return quantity" style={styles.stepBtn} onPress={() => handleIncrementReturn(item.saleItemId, item.returnableQuantity)}>
                     <Ionicons name="add" size={18} color={theme.colors.text.primary} />
                   </TouchableOpacity>
                 </View>
              </View>
            ))}

            <Text>Refund method for any amount paid out</Text>
            <Text style={{color:theme.colors.text.primary}}>Condition for selected units · process different conditions separately</Text>
            <Tabs items={['Quarantine','Damaged','Restock']} value={condition} onChange={setCondition}/>
            <Text style={{color:theme.colors.text.secondary}}>{condition === 'Restock' ? 'Inspect before restocking. Expired, recalled, disposed and cold-chain stock stays isolated.' : 'Keep these units separate. Record disposal under Cashier shifts.'}</Text>
            <Text style={{color:theme.colors.text.primary}}>Credit adjustment {formatCurrency((refundValue-expectedPayout)/100)} · Payout {formatCurrency(expectedPayout/100)}</Text>
            <Field label="Return reason"  value={reason} onChange={setReason}/>
            <Tabs items={['Cash','UPI','Card']} value={refundMode} onChange={setRefundMode}/>
            {refundMode !== 'Cash' && expectedPayout > 0 && <>
              <Text style={{color:theme.colors.text.secondary}}>This records a refund only. Verify the payout after any credit adjustment.</Text>
              <Field label="Completed refund reference" value={reference} onChange={setReference}/>
            </>}
            <TouchableOpacity 
              style={[styles.processBtn, { backgroundColor: theme.colors.danger, marginTop: 24 }]}
              onPress={processReturn}
              disabled={createReturn.isPending}
            >
              {createReturn.isPending ? <ActivityIndicator color={theme.colors.text.inverse} /> : <Text style={{ color: theme.colors.text.inverse, fontFamily: theme.typography.family.semiBold, fontSize: 16 }}>Confirm Return</Text>}
            </TouchableOpacity>
         </ScrollView>
       </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingCenter: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  headerLite: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingBottom: 12 },
  card: { borderRadius: 16, padding: 16, marginBottom: 16 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  strongBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  divider: { height: 1, backgroundColor: 'rgba(0,0,0,0.05)', marginVertical: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '600', marginBottom: 8, marginLeft: 4, opacity: 0.8 },
  itemRow: { paddingVertical: 12, paddingHorizontal: 8 },
  borderBottom: { borderBottomWidth: 1, borderBottomColor: 'rgba(0,0,0,0.05)' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  modeBadge: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12 },
  actionsFooter: { flexDirection: 'row', padding: 16, borderTopWidth: 0.5, gap: 12 },
  actionBtnOutline: { flex: 1, flexDirection: 'row', minHeight: 48, borderRadius: 12, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
  actionBtnSolid: { flex: 2, flexDirection: 'row', minHeight: 48, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  returnItemRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, borderBottomWidth: 0.5 },
  stepper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 8, padding: 4 },
  stepBtn: { padding: 4 },
  processBtn: { height: 56, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginBottom: 40 }
});
