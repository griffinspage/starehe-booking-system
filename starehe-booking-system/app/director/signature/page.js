// app/director/signature/page.js
// The Director's saved signature and office stamp, used when signing.

import SavedSignatureManager from '@/components/approvals/SavedSignatureManager';
import SavedStampManager from '@/components/approvals/SavedStampManager';

export const metadata = { title: 'Signature & Stamp · Director · Starehe SBMS' };

export default function DirectorSignaturePage() {
  return (
    <div className="space-y-10">
      <SavedSignatureManager />
      <div className="border-t border-border pt-8">
        <SavedStampManager />
      </div>
    </div>
  );
}
