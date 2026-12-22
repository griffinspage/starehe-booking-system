// pdf/RequisitionDocument.js
// Server-only: the requisition form on its own (for the kitchen, and the
// kitchen-signed copy sent back to the patron). No student list.

import { Document } from '@react-pdf/renderer';
import RequisitionPage from '@/pdf/RequisitionPage';

export default function RequisitionDocument(props) {
  return (
    <Document title={`Requisition — ${props.masterList?.function_name || props.booking?.function_name || 'Club function'}`}>
      <RequisitionPage {...props} />
    </Document>
  );
}
