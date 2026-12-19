'use client';

import { useState } from 'react';
import clsx from 'clsx';
import notify from '@/lib/notify';
import { LuDownload, LuLoaderCircle } from 'react-icons/lu';

export default function DownloadApprovedPdf({ bookingId, className, variant = 'dark' }) {
  const [loading, setLoading] = useState(false);

  async function handleDownload() {
    try {
      setLoading(true);

      const response = await fetch(
        `/api/pdf/download?bookingId=${encodeURIComponent(bookingId)}`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || 'Could not access the PDF.'
        );
      }

      window.open(
        data.url,
        '_blank',
        'noopener,noreferrer'
      );
    } catch (error) {
      console.error('PDF download error:', error);
      notify.error("Couldn't open the PDF", error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={loading}
      className={clsx(
        'inline-flex items-center rounded-lg px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60',
        variant === 'light' ? 'bg-white text-night hover:bg-butter' : 'bg-night text-white hover:bg-night-700',
        className ?? 'mt-3'
      )}
    >
      {loading ? (
        <>
          <LuLoaderCircle className="mr-2 h-4 w-4 animate-spin" />
          Preparing PDF...
        </>
      ) : (
        <>
          <LuDownload className="mr-2 h-4 w-4" />
          Download PDF
        </>
      )}
    </button>
  );
}