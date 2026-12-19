'use client';

import { useEffect, useState } from 'react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import Textarea from '@/components/ui/Textarea';

/**
 * Confirm an action with a written note (e.g. a suspension reason).
 * onConfirm(text) may return a promise; the modal stays open until it resolves
 * and closes only when it returns true.
 */
export default function NoteModal({
  open,
  onClose,
  title,
  description,
  label,
  placeholder,
  confirmLabel,
  variant = 'primary',
  required = true,
  minLength = 3,
  maxLength = 1000,
  onConfirm,
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (open) {
      setText('');
      setTouched(false);
      setBusy(false);
    }
  }, [open]);

  const trimmed = text.trim();
  const tooShort = required ? trimmed.length < minLength : trimmed.length > 0 && trimmed.length < 1;
  const error = touched && tooShort ? `Please write at least ${minLength} characters.` : null;

  async function submit() {
    setTouched(true);
    if (tooShort || trimmed.length > maxLength) return;
    setBusy(true);
    try {
      const ok = await onConfirm(trimmed);
      if (ok) onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant={variant} onClick={submit} loading={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <Textarea
        id="director-note"
        data-autofocus
        label={label}
        placeholder={placeholder}
        rows={5}
        maxLength={maxLength}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => setTouched(true)}
        error={error}
      />
      <p className="mt-1.5 text-right text-[11px] text-ink-faint">
        {trimmed.length}/{maxLength}
        {!required && ' · optional'}
      </p>
    </Modal>
  );
}
