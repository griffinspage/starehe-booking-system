import SavedSignatureManager from '@/components/approvals/SavedSignatureManager';
import SavedStampManager from '@/components/approvals/SavedStampManager';

export const metadata = { title: 'Signature & Stamp · Starehe SBMS' };

export default function SignaturePage() {
  return (
    <div className="space-y-10">
      <SavedSignatureManager />
      <div className="border-t border-border pt-8">
        <SavedStampManager />
      </div>
    </div>
  );
}
