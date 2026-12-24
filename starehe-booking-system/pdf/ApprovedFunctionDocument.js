// pdf/ApprovedFunctionDocument.js
// Server-only React-PDF template: cover, master list (all five signatures)
// and, unless includeRequisition is false, the requisition form.
// Rendered by lib/documents.js — never imported into a Client Component.

import { Document, Page, Text, View } from '@react-pdf/renderer';
import { cellValue, normalizeColumns } from '@/utils/masterListColumns';
import { formatTime12h, formatDate } from '@/utils/time';
import { styles, SignatureBox, PageNumber, Footer } from '@/pdf/shared';
import RequisitionPage from '@/pdf/RequisitionPage';

const ROLE_LABELS = {
  sm1: 'Senior Master 1',
  sm2: 'Senior Master 2',
  sm3: 'Senior Master 3',
  sm4: 'Senior Master 4',
  welfare_head: 'Head of Student Welfare',
};

/**
 * approvals:        approval rows in chain order
 * signatureSrc:     approvalId → image source for the master list signatures
 * stampSrc:         approvalId → stamp image, when the approver stamped
 * requisitionSigner:{ src, name, date } — Welfare's signature on the requisition
 * kitchen:          kitchen sign-off, or null (box left blank)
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
  kitchen = null,
  includeRequisition = true,
}) {
  const columns = normalizeColumns(masterList?.column_config);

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

      {/* Master list */}
      <Page size="A4" style={styles.page}>
        <Text style={styles.eyebrow}>MASTER LIST</Text>
        <Text style={styles.sectionHeader}>{masterList?.function_name || booking?.function_name}</Text>
        <View style={styles.row}><Text style={styles.label}>Club</Text><Text style={styles.value}>{masterList?.club_name}</Text></View>
        <View style={styles.row}><Text style={styles.label}>Venue</Text><Text style={styles.value}>{masterList?.venue}</Text></View>
        <View style={styles.row}><Text style={styles.label}>Date / Departure</Text><Text style={styles.value}>{formatDate(masterList?.function_date, '')} · {formatTime12h(masterList?.departure_time || masterList?.function_time, '—')}</Text></View>
        <View style={styles.row}><Text style={styles.label}>Teacher in Charge</Text><Text style={styles.value}>{masterList?.teacher_in_charge}</Text></View>
        <View style={styles.row}><Text style={styles.label}>Purpose</Text><Text style={styles.value}>{masterList?.purpose}</Text></View>

        <View style={styles.table}>
          <View style={styles.tableRow} fixed>
            <Text style={[styles.tableHeaderCell, styles.indexCell]}>#</Text>
            {columns.map((c) => (
              <Text key={c.key} style={styles.tableHeaderCell}>{c.label}</Text>
            ))}
          </View>
          {(students || []).map((s, i) => {
            const flagType = s.flag_type || '';
            return (
              <View key={s.id || i} style={styles.tableRow} wrap={false}>
                <Text style={[styles.tableCell, styles.indexCell]}>{i + 1}</Text>
                {columns.map((c) => {
                  const value = String(cellValue(s, c.key) ?? '');
                  if (c.key !== 'student_name') {
                    return <Text key={c.key} style={styles.tableCell}>{value}</Text>;
                  }
                  return (
                    <Text
                      key={c.key}
                      style={[
                        styles.tableCell,
                        flagType ? { textDecoration: 'line-through' } : {},
                        flagType === 'discipline' ? { fontFamily: 'Helvetica-Bold' } : {},
                      ]}
                    >
                      {value}
                      {flagType ? (flagType === 'academic' ? ' *' : ' **') : ''}
                    </Text>
                  );
                })}
              </View>
            );
          })}
        </View>
        <Text style={{ fontSize: 7, color: '#8b93a0', marginTop: 4 }}>
          * Flagged — low academic performance    ** Flagged — indiscipline. Flagged students are not permitted to attend.
        </Text>

        <View style={styles.signatureGrid}>
          {(approvals || []).map((a) => (
            <SignatureBox
              key={a.id}
              src={signatureSrc[a.id]}
              stamp={stampSrc[a.id]}
              role={ROLE_LABELS[a.approver_role] || a.approver_role}
              name={signerNames[a.id]}
              date={a.decided_at}
            />
          ))}
        </View>
        <Footer />
        <PageNumber />
      </Page>

      {/* Requisition (left out of the patron's copy at Welfare sign-off: the
          patron receives it from the Kitchen Department once signed) */}
      {includeRequisition && (
        <RequisitionPage
          booking={booking}
          masterList={masterList}
          requisition={requisition}
          welfare={requisitionSigner}
          kitchen={kitchen}
        />
      )}
    </Document>
  );
}
