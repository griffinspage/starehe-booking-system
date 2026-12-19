'use client';

import { useEffect, useState } from 'react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { setConfirmListener } from '@/lib/confirm';

export default function ConfirmHost() {
  const [request, setRequest] = useState(null);

  useEffect(() => {
    setConfirmListener((req) => setRequest(req));
    return () => setConfirmListener(null);
  }, []);

  function close(answer) {
    request?.resolve(answer);
    setRequest(null);
  }

  return (
    <Modal
      open={Boolean(request)}
      onClose={() => close(false)}
      size="sm"
      title={request?.title || 'Are you sure?'}
      footer={
        <>
          {/* Destructive actions focus Cancel, so Enter can't delete by accident */}
          <Button variant="secondary" onClick={() => close(false)} data-autofocus={request?.tone === 'danger' ? true : undefined}>
            {request?.cancelLabel || 'Cancel'}
          </Button>
          <Button
            variant={request?.tone === 'danger' ? 'danger' : 'primary'}
            onClick={() => close(true)}
            data-autofocus={request?.tone === 'danger' ? undefined : true}
          >
            {request?.confirmLabel || 'Confirm'}
          </Button>
        </>
      }
    >
      {request?.message && <p className="text-sm leading-relaxed text-ink-muted">{request.message}</p>}
    </Modal>
  );
}
