import { useState } from 'react';
import { Act, Dialog, Field, Problem, T } from '../ui';
import { api, useJob } from '../data';

export function ApprovalPin({ user }: { user?: string }) {
  const [open, show] = useState(false);
  const [pin, set] = useState(''),
    [again, repeat] = useState('');
  const job = useJob();
  const label = user ? 'Set supervisor PIN' : 'Set my approval PIN';
  const close = () => {
    show(false);
    set('');
    repeat('');
    job.clear();
  };
  return (
    <>
      <Act label={label} kind="outline" onPress={() => show(true)} />
      {open && (
        <Dialog title={label} close={close}>
          <T>
            Use 4 to 12 digits. This replaces the previous pharmacy PIN for wholesale approval, payment review
            and stock corrections.
          </T>
          <Field label="New PIN" value={pin} onChange={set} maxLength={12} secureTextEntry />
          <Field label="Repeat PIN" value={again} onChange={repeat} maxLength={12} secureTextEntry />
          <Problem error={job.error} />
          <Act
            label="Save PIN"
            busy={job.pending}
            disabled={!/^\d{4,12}$/.test(pin) || pin !== again}
            onPress={() =>
              job.run(
                () =>
                  api.post(
                    '/owner/medical/approval-pin',
                    { user_id: user, pin },
                    { 'axios-retry': { retries: 0 } },
                  ),
                'Approval PIN updated',
                close,
              )
            }
          />
        </Dialog>
      )}
    </>
  );
}
