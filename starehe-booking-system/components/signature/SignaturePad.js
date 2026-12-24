'use client';

import { useEffect, useRef, useImperativeHandle, forwardRef, useState } from 'react';
import SignatureCanvas from 'react-signature-canvas';
import { LuEraser } from 'react-icons/lu';

const CanvasComponent = SignatureCanvas.default || SignatureCanvas;

/**
 * Digital signature pad. Use a ref to call:
 *   - isEmpty()   -> boolean
 *   - getBlob()   -> Promise<Blob|null> (PNG, ready to upload to Supabase Storage)
 *   - clear()     -> void
 * onBegin()      -> called when the signer starts drawing
 *
 * The drawing is never lost when the window changes size (on phones and
 * tablets this happens whenever the address bar slides in or out while
 * scrolling): the library's clear-on-resize is off, and the canvas is only
 * re-sized when its width really changes, with the strokes redrawn.
 */
const SignaturePad = forwardRef(function SignaturePad({ onBegin }, ref) {
  const padRef = useRef(null);
  const [isEmpty, setIsEmpty] = useState(true);

  useEffect(() => {
    let lastWidth = padRef.current?.getCanvas()?.offsetWidth || 0;
    function onResize() {
      const pad = padRef.current;
      const canvas = pad?.getCanvas();
      if (!canvas) return;
      const width = canvas.offsetWidth;
      if (!width || width === lastWidth) return; // height-only change (scrolling) → keep as is
      lastWidth = width;
      const strokes = pad.toData();
      const ratio = Math.max(window.devicePixelRatio || 1, 1);
      canvas.width = width * ratio;
      canvas.height = canvas.offsetHeight * ratio;
      canvas.getContext('2d').scale(ratio, ratio);
      pad.clear();
      if (strokes.length) pad.fromData(strokes);
    }
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useImperativeHandle(ref, () => ({
    isEmpty() {
      return padRef.current?.isEmpty() ?? true;
    },
    async getBlob() {
      if (!padRef.current || padRef.current.isEmpty()) return null;
      // Straight from the canvas — no fetch() of a data: URL, which the
      // site's Content-Security-Policy (connect-src) would block.
      const canvas = padRef.current.getTrimmedCanvas();
      return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob || null), 'image/png'));
    },
    clear() {
      padRef.current?.clear();
      setIsEmpty(true);
    },
  }));

  return (
    <div>
      <div className="overflow-hidden rounded-lg border border-border bg-white">
        <CanvasComponent
          ref={padRef}
          penColor="#1c2530"
          clearOnResize={false}
          canvasProps={{ className: 'h-40 w-full touch-none' }}
          onBegin={() => onBegin?.()}
          onEnd={() => setIsEmpty(padRef.current?.isEmpty() ?? true)}
        />
      </div>
      <div className="mt-2 flex items-center justify-between">
        <p className="text-xs text-ink-faint">
          {isEmpty ? 'Sign above using your mouse, stylus, or finger.' : 'Signature captured.'}
        </p>
        <button
          type="button"
          onClick={() => {
            padRef.current?.clear();
            setIsEmpty(true);
          }}
          className="flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-status-rejected"
        >
          <LuEraser className="h-3.5 w-3.5" /> Clear
        </button>
      </div>
    </div>
  );
});

export default SignaturePad;
