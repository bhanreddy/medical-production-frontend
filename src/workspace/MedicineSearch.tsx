import { useState } from 'react';
import { Pressable, ActivityIndicator, Platform } from 'react-native';
import { useProductSearch, type SearchResult } from '@/hooks/useProductSearch';
import { Line, Field, T, Col, Problem, useSpace, grow } from './ui';
import { money, useKeys } from './data';
export function MedicineSearch({
  onPick,
  onScan,
  label = 'Search medicines',
  initial = '',
  sell = false,
}: {
  onScan?: (code: string) => void;
  onPick: (item: SearchResult) => void;
  label?: string;
  initial?: string;
  sell?: boolean;
}) {
  const [q, set] = useState(initial),
    [index, highlight] = useState(0),
    { c } = useSpace();
  const { results, error, isSearching } = useProductSearch(q);
  const choose = (i: number) => {
    if (results[i]) {
      onPick(results[i]);
      set('');
      highlight(0);
    }
  };
  useKeys((e) => {
    if (!results.length || !(e.target as HTMLElement)?.closest('[data-testid="medicine-search"]')) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      highlight((index + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
    }
    if (e.key === 'Escape') set('');
  });
  return (
    <Col style={{ gap: 6 }}>
      <Field
        testID="medicine-search"
        label={label}
        value={q}
        onChange={(v) => {
          set(v);
          highlight(0);
        }}
        onSubmitEditing={() => {
          if (onScan && /^(\]d2|\]C1|\(01\)|\d{8,})/.test(q)) {
            onScan(q);
            set('');
            return;
          }
          choose(index);
        }}
        blurOnSubmit={false}
        placeholder={sell ? 'Search a medicine or scan its barcode' : 'Name, generic or barcode…'}
        autoFocus={sell && Platform.OS === 'web'}
      />
      <Problem error={error} />
      {isSearching && <ActivityIndicator color={c.primary} />}
      {!isSearching && q.length >= 2 && !results.length && !error && <T muted>No matching medicines</T>}
      {results.map(({ product: p, totalStock, bestBatch, nearestExpiry, batches }, i) => (
        <Pressable
          key={p.id}
          onHoverIn={() => highlight(i)}
          onPress={() => choose(i)}
          style={{ backgroundColor: index === i ? c.primaryLight : c.surface, padding: 11, borderRadius: 9 }}
        >
          <Line>
            <Col style={{ ...grow, gap: 3 }}>
              <T bold>{p.name}</T>
              <T muted size={12}>
                {[
                  p.composition,
                  p.manufacturer,
                  p.prescription_required ? 'Rx required' : '',
                  p.cold_chain_required ? 'Cold chain' : '',
                  p.schedule_classification === 'NONE' ? '' : p.schedule_classification,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </T>
              {bestBatch && (
                <T size={11}>
                  {bestBatch.batch_number} · Exp {nearestExpiry}
                  {batches && batches.length > 1 ? ` · +${batches.length - 1} more batch${batches.length > 2 ? 'es' : ''}` : ''}
                </T>
              )}
            </Col>
            <Col style={{ gap: 2 }}>
              <T bold>{money(bestBatch?.sales_rate || bestBatch?.mrp)}</T>
              <T size={11} color={totalStock ? c.success : c.danger}>
                {totalStock} in stock
              </T>
            </Col>
          </Line>
        </Pressable>
      ))}
    </Col>
  );
}
