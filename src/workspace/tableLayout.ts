/** Calculate the minimum horizontal width for a table before scrolling kicks in. */
export function tableMinWidth(weights: (number | undefined)[]): number {
  return (
    weights.reduce<number>(
      (sum, weight) => sum + Math.max(68, Math.round((weight || 1) * 94)),
      28,
    ) +
    10 * Math.max(0, weights.length - 1)
  );
}

/** Lock desktop tables to the measured container viewport unless they must pan horizontally. */
export function tableWidth(viewportWidth: number, minWidth: number): number {
  return viewportWidth > 0 ? Math.max(viewportWidth, minWidth) : minWidth;
}

/** Parse a `key|title|weight` pipe-delimited table column spec. */
export function parseColumnSpec(spec: string): {
  key: string;
  title?: string;
  weight?: number;
} {
  const [rawKey, rawTitle, rawWeight] = spec.split('|');
  const parsed = rawWeight ? Number(rawWeight) : NaN;
  return {
    key: rawKey,
    title: rawTitle || undefined,
    weight: Number.isFinite(parsed) && parsed > 0 ? parsed : undefined,
  };
}
