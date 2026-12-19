'use client';

import { Toaster } from 'react-hot-toast';
import ConfirmHost from '@/components/ui/ConfirmHost';

/** Hosts in-app messages (lib/notify.js) and confirm dialogs (lib/confirm.js). */
export default function ToastProvider() {
  return (
    <>
      <Toaster position="top-right" gutter={10} containerStyle={{ top: 20, right: 20 }} />
      <ConfirmHost />
    </>
  );
}
