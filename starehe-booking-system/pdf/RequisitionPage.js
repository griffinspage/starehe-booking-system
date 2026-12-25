// pdf/RequisitionPage.js
// The requisition form as one A4 page. Used inside the approved bundle
// (master list + requisition) and on its own for the kitchen-signed copy.

import { Page, Text, View } from '@react-pdf/renderer';
import { formatTime12h, formatDate } from '@/utils/time';
import { styles, SignatureBox, PageNumber, Footer, pdfDate } from '@/pdf/shared';

export const REQUISITION_ITEMS = [
  ['needs_food', 'Food'],
  ['needs_water', 'Water'],
  ['needs_bus', 'Bus'],
  ['needs_projector', 'Projector'],
  ['needs_computer_lab', 'Computer Laboratory'],
  ['needs_sound_system', 'Sound System'],
  ['needs_microphone', 'Microphone'],
  ['needs_other', 'Other'],
];

/**
 * welfare:  { src, stamp, name, date }            — Head of Student Welfare
 * director: { src, stamp, name, date } | null     — the Director, only on bookings
 *           where the patron asked for the Director's approval
 * kitchen:  { src, stamp, name, date, note } | null — Kitchen Department (blank box until cleared)
 */
export default function RequisitionPage({ booking, masterList, requisition, welfare, director = null, kitchen }) {
  const items = REQUISITION_ITEMS.filter(([key]) => requisition?.[key]);
  const functionName = masterList?.function_name || booking?.function_name;

  return (
    <Page size="A4" style={styles.page}>
      <Text style={styles.eyebrow}>REQUISITION FORM</Text>
      <Text style={styles.sectionHeader}>{functionName || 'Club function'}</Text>

      <View style={styles.row}><Text style={styles.label}>Club</Text><Text style={styles.value}>{masterList?.club_name || '—'}</Text></View>
      <View style={styles.row}><Text style={styles.label}>Booking No.</Text><Text style={styles.value}>{booking?.booking_number || '—'}</Text></View>
      <View style={styles.row}><Text style={styles.label}>Date</Text><Text style={styles.value}>{formatDate(masterList?.function_date || booking?.booking_date, '—')}</Text></View>
      <View style={styles.row}><Text style={styles.label}>Venue</Text><Text style={styles.value}>{masterList?.venue || booking?.venue || '—'}</Text></View>
      <View style={styles.row}><Text style={styles.label}>Teacher in Charge</Text><Text style={styles.value}>{masterList?.teacher_in_charge || '—'}</Text></View>

      <Text style={{ fontFamily: 'Helvetica-Bold', marginTop: 14, marginBottom: 4 }}>Resources Needed</Text>
      <View style={styles.checkGrid}>
        {items.length === 0 ? (
          <Text style={styles.checkItem}>None</Text>
        ) : (
          items.map(([key, label]) => (
            <Text key={key} style={styles.checkItem}>• {label}</Text>
          ))
        )}
      </View>
      {requisition?.needs_other && requisition?.other_description ? (
        <View style={styles.row}><Text style={styles.label}>Other</Text><Text style={styles.value}>{requisition.other_description}</Text></View>
      ) : null}

      <View style={styles.row}><Text style={styles.label}>Requirements</Text><Text style={styles.value}>{requisition?.requirements_description || '—'}</Text></View>
      <View style={styles.row}><Text style={styles.label}>Number of Students</Text><Text style={styles.value}>{requisition?.estimated_students ?? '—'}</Text></View>
      <View style={styles.row}><Text style={styles.label}>Departure Time</Text><Text style={styles.value}>{formatTime12h(requisition?.departure_time || masterList?.departure_time, '—')}</Text></View>
      <View style={styles.row}><Text style={styles.label}>Return Time</Text><Text style={styles.value}>{formatTime12h(requisition?.return_time || masterList?.return_time, '—')}</Text></View>
      <View style={styles.row}><Text style={styles.label}>Special Notes</Text><Text style={styles.value}>{requisition?.special_notes || '—'}</Text></View>

      {requisition?.welfare_note ? (
        <View style={styles.note}>
          <Text style={{ fontFamily: 'Helvetica-Bold', marginBottom: 2 }}>Note from the Head of Student Welfare</Text>
          <Text>{requisition.welfare_note}</Text>
        </View>
      ) : null}

      <View style={styles.signatureGrid}>
        <SignatureBox src={welfare?.src} stamp={welfare?.stamp} role="Head of Student Welfare" name={welfare?.name} date={welfare?.date} />
        {director ? (
          <SignatureBox src={director.src} stamp={director.stamp} role="Director" name={director.name} date={director.date} />
        ) : null}
        <SignatureBox
          src={kitchen?.src}
          stamp={kitchen?.stamp}
          role="Kitchen Department"
          name={kitchen?.name}
          date={kitchen?.date}
          pendingText="Awaiting kitchen sign-off"
        />
      </View>

      {kitchen?.note ? (
        <View style={styles.note}>
          <Text style={{ fontFamily: 'Helvetica-Bold', marginBottom: 2 }}>Kitchen note</Text>
          <Text>{kitchen.note}</Text>
        </View>
      ) : null}
      {kitchen?.date ? (
        <Text style={{ fontSize: 8, color: '#5b6472', marginTop: 6 }}>Cleared by the Kitchen Department on {pdfDate(kitchen.date)}.</Text>
      ) : null}

      <Footer />
      <PageNumber />
    </Page>
  );
}
