export const RADAR_CONFIG = {
  /** Days ahead to flag “near expiry” in inventory radar (align with dashboard KPI if possible) */
  expiryWarningDays: 30,
} as const;

export const BILL_PRINT_COPY = {
  thankYou: 'Thank you for your purchase!',
  returnPolicy: 'Medicines once sold cannot be returned or exchanged.',
  closingWish: 'Get well soon!',
  propPrefix: 'Prop:',
} as const;
