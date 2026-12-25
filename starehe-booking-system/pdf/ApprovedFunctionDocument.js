// pdf/ApprovedFunctionDocument.js
// Server-only React-PDF template: cover, master list (all five signatures)
// and, unless includeRequisition is false, the requisition form.
// Rendered by lib/documents.js — never imported into a Client Component.

import { Document, Page, Text, View } from '@react-pdf/renderer';
import { formatDate } from '@/utils/time';
import { styles } from '@/pdf/shared';
import MasterListPage from '@/pdf/MasterListPage';
import RequisitionPage from '@/pdf/RequisitionPage';

/**
 * approvals:        approval rows in chain order
 * signatureSrc:     approvalId → image source for the master list signatures
 * stampSrc:         approvalId → stamp image, when the approver stamped
 * requisitionSigner:{ src, name, date } — Welfare's signature on the requisition
 * kitchen:          kitchen sign-off, or null (box left blank)
 * headerImage:      header picture of a custom form template, or null
 */
export default function ApprovedFunctionDocument({
  schoolName,
  booking,
  masterList,
  students,
  requisition,
  approvals,
  signatureSrc = {},
  stampSrc = {},
  signerNames = {},
  requisitionSigner,
  requisitionDirector = null,
  kitchen = null,
  includeRequisition = true,
  headerImage = null,
}) {
  return (
    <Document title={`Approved — ${masterList?.function_name || booking?.function_name || 'Club function'}`}>
      {/* Cover page */}
      <Page size="A4" style={styles.page}>
        <Text style={styles.coverTitle}>{masterList?.function_name || booking?.function_name}</Text>
        <Text style={styles.coverSubtitle}>{masterList?.club_name}</Text>
        <Text style={styles.coverSubtitle}>{formatDate(masterList?.function_date, '')} · {masterList?.venue}</Text>
        <View style={styles.coverMeta}>
          <Text>{schoolName}</Text>
          <Text>Booking No. {booking?.booking_number}</Text>
        </View>
      </Page>

      {/* Master list, printed in the patron's chosen form template */}
      <MasterListPage
        booking={booking}
        masterList={masterList}
        students={students}
        approvals={approvals}
        signatureSrc={signatureSrc}
        stampSrc={stampSrc}
        signerNames={signerNames}
        headerImage={headerImage}
      />

      {/* Requisition (left out of the patron's copy at Welfare sign-off: the
          patron receives it from the Kitchen Department once signed) */}
      {includeRequisition && (
        <RequisitionPage
          booking={booking}
          masterList={masterList}
          requisition={requisition}
          welfare={requisitionSigner}
          director={requisitionDirector}
          kitchen={kitchen}
        />
      )}
    </Document>
  );
}
