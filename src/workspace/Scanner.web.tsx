import React, { useRef, useEffect, useState } from 'react';
import { Problem } from './ui';
export default function Scanner({ onScan }: { onScan: (s: string) => void }) {
  const ref = useRef<HTMLVideoElement>(null),
    callback = useRef(onScan),
    [error, set] = useState('');
  callback.current = onScan;
  useEffect(() => {
    let active = true,
      stop: (() => void) | undefined;
    void import('@zxing/browser')
      .then(async ({ BrowserMultiFormatReader }) => {
        if (!ref.current || !active) return;
        const ctrl = await new BrowserMultiFormatReader().decodeFromVideoDevice(
          undefined,
          ref.current,
          (result) => {
            if (active && result) {
              active = false;
              callback.current(result.getText());
            }
          },
        );
        stop = () => ctrl.stop();
        if (!active) stop();
      })
      .catch(() => {
        if (active) set('Camera unavailable. Check permissions or enter the barcode manually.');
      });
    return () => {
      active = false;
      stop?.();
    };
  }, []);
  return error ? <Problem error={error} /> : <video ref={ref} muted playsInline style={{ width: '100%' }} />;
}
