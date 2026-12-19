'use client';

import { Toaster } from 'react-hot-toast';

export default function ToastProvider() {
  return (
    <Toaster
      position="top-right"
      toastOptions={{
        duration: 4000,
        style: {
          background: '#ffffff',
          color: '#1A1713',
          border: '1px solid #E8E2D6',
          borderRadius: '10px',
          fontSize: '14px',
          boxShadow: '0 8px 24px -12px rgba(26,23,19,0.18)',
        },
        success: { iconTheme: { primary: '#0245A5', secondary: '#ffffff' } },
        error: { iconTheme: { primary: '#C02804', secondary: '#ffffff' } },
      }}
    />
  );
}
