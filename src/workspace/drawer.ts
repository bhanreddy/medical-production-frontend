// A user-selected serial ESC/POS printer with a drawer connected to its kick port.
let port: any;
let binding = '';
export function drawerConnected(slot: string) {
  return binding === slot && !!port?.writable;
}
export async function toggleDrawer(slot: string) {
  if (port) {
    await port.close();
    port = undefined;
    const same = binding === slot;
    binding = '';
    if (same) return false;
  }
  const serial = typeof navigator !== 'undefined' && (navigator as any).serial;
  if (!serial) throw Error('Use a desktop browser with Web Serial and a compatible ESC/POS printer.');
  const selected = await serial.requestPort();
  await selected.open({ baudRate: 9600 });
  binding = slot;
  port = selected;
  return true;
}
export async function pulseDrawer(slot: string) {
  if (!drawerConnected(slot)) return;
  const writer = port.writable.getWriter();
  try {
    await writer.write(new Uint8Array([27, 112, 0, 25, 250]));
  } finally {
    writer.releaseLock();
  }
}
