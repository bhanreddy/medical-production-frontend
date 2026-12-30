import * as SecureStore from 'expo-secure-store';

// Checkout slots hold random request keys. Separate draft slots hold anonymous line IDs and quantities.
// Compare before writing so an older response cannot erase a newer checkout.
let writing = Promise.resolve();
export async function checkoutJournal(slot: string, expected?: string | null, next?: string | null) {
  const update = (current: string | null) => {
    if (expected === undefined) return current;
    if (expected !== current) throw Error('The previous checkout changed. Check Billing before continuing.');
    return next ?? null;
  };
  if (typeof document === 'undefined') {
    const task = writing.then(async () => {
      const current = await SecureStore.getItemAsync(slot);
      const result = update(current);
      if (result !== current) {
        if (result) await SecureStore.setItemAsync(slot, result);
        else await SecureStore.deleteItemAsync(slot);
      }
      return result;
    });
    writing = task.then(
      () => {},
      () => {},
    );
    return task;
  }
  // One read/write transaction serializes simultaneous tabs of the same store.
  return new Promise<string | null>((resolve, reject) => {
    const open = indexedDB.open('medpos-checkout', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('pending');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('pending', 'readwrite');
      const store = tx.objectStore('pending');
      const read = store.get(slot);
      let result: string | null;
      read.onsuccess = () => {
        try {
          const current = read.result ?? null;
          result = update(current);
          if (current !== result) {
            if (result) store.put(result, slot);
            else store.delete(slot);
          }
        } catch (error) {
          reject(error);
          tx.abort();
        }
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error || Error('Could not save checkout.'));
      };
      tx.oncomplete = () => {
        db.close();
        resolve(result);
      };
    };
  });
}
