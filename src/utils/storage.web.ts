// Preferences only. Credentials have their own storage policy.
export const store = {
  getString: (k: string) => localStorage.getItem(k) ?? undefined,
  set: (k: string, v: string) => localStorage.setItem(k, v),
  delete: (k: string) => localStorage.removeItem(k),
  contains: (k: string) => localStorage.getItem(k) !== null,
};
