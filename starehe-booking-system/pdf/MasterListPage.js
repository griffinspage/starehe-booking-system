// pdf/MasterListPage.js
// Server-only React-PDF page: the signed master list, printed in the form
// template the patron chose (see utils/masterListTemplates):
//   - Simple list: the original plain layout
//   - Starehe movement form: crest + school header + CNS logo, form
//     fields, table, department footer
//   - Kenya Music Festival form: headed form with extra sections
//   - Custom: the patron's cleaned header picture + their fields/columns
// Every template ends with the school's approval signatures.

import { Image, Page, Text, View, StyleSheet, Svg, Path, Circle } from '@react-pdf/renderer';
import { cellValue, normalizeColumns } from '@/utils/masterListColumns';
import { formatTime12h, formatDate } from '@/utils/time';
import {
  fieldValue,
  genderCounts,
  isDateSource,
  isSimpleLayout,
  layoutOfMasterList,
} from '@/utils/masterListTemplates';
import { CREST_DATA_URI, CREST_HEIGHT, CREST_WIDTH } from '@/components/brand/crestDataUri';
import { styles, SignatureBox, PageNumber, Footer, INK } from '@/pdf/shared';

const ROLE_LABELS = {
  sm1: 'Senior Master 1',
  sm2: 'Senior Master 2',
  sm3: 'Senior Master 3',
  sm4: 'Senior Master 4',
  welfare_head: 'Head of Student Welfare',
  principal: 'Principal',
  director: 'Director',
};

const LINE = '#1f2937';
const CNS_BLUE = '#0245A5';
const CNS_RED = '#DB2E05';

const t = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  crest: { width: 58, height: (58 * CREST_HEIGHT) / CREST_WIDTH },
  headerText: { flex: 1, alignItems: 'center' },
  side: { width: 58 },
  title: { fontSize: 15, fontFamily: 'Helvetica-Bold', textAlign: 'center', color: INK, marginBottom: 3 },
  heading: { fontSize: 10.5, fontFamily: 'Helvetica-Bold', textAlign: 'center', color: INK, marginBottom: 1.5 },
  line: { fontSize: 9, textAlign: 'center', color: INK, marginBottom: 1 },
  small: { fontSize: 8, textAlign: 'center', color: INK },
  headerImage: { width: '100%', maxHeight: 150, objectFit: 'contain', marginBottom: 10 },
  rule: { borderBottom: `0.8 solid ${LINE}`, marginBottom: 8 },
  fieldRow: { flexDirection: 'row', marginBottom: 6 },
  field: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', paddingRight: 10 },
  fieldLabel: { fontSize: 8.5, fontFamily: 'Helvetica-Bold', marginRight: 4 },
  fieldValue: { flex: 1, fontSize: 9, borderBottom: `0.6 solid ${LINE}`, paddingBottom: 1, minHeight: 11 },
  tableTitle: { fontSize: 8.5, fontFamily: 'Helvetica-Bold', marginTop: 6, marginBottom: 3 },
  // Borders sit on the cells (not the table) so a table that continues on
  // the next page stays closed on every side.
  table: {},
  row: { flexDirection: 'row' },
  th: { padding: 3.5, borderTop: `0.7 solid ${LINE}`, borderRight: `0.7 solid ${LINE}`, borderBottom: `0.7 solid ${LINE}`, fontFamily: 'Helvetica-Bold', fontSize: 8 },
  td: { padding: 3.5, borderRight: `0.7 solid ${LINE}`, borderBottom: `0.7 solid ${LINE}`, fontSize: 8, minHeight: 15 },
  index: { width: 26, flexGrow: 0, flexShrink: 0, textAlign: 'center', borderLeft: `0.7 solid ${LINE}` },
  sectionTitle: { fontSize: 8.5, fontFamily: 'Helvetica-Bold', marginTop: 12, marginBottom: 3 },
  counts: { marginTop: 6, fontSize: 9 },
  countLine: { marginBottom: 1.5 },
  certifyBlock: { marginTop: 12 },
  certifyTitle: { fontSize: 9, fontFamily: 'Helvetica-Bold', marginBottom: 3 },
  certifyText: { fontSize: 9, marginBottom: 8 },
  signLine: { flexDirection: 'row' },
  signPart: { flexDirection: 'row', alignItems: 'flex-end', marginRight: 12 },
  signLabel: { fontSize: 9, marginRight: 4 },
  blank: { borderBottom: `0.6 solid ${LINE}`, height: 11 },
  stampBox: { width: 150, height: 60, border: `0.6 dashed ${LINE}`, marginTop: 2 },
  approvalsTitle: { fontSize: 8, fontFamily: 'Helvetica-Bold', letterSpacing: 1.1, marginTop: 18, color: '#0245A5' },
  legend: { fontSize: 7, color: '#5b6472', marginTop: 4 },
  footerBlock: { marginTop: 14, alignItems: 'center' },
  footerLine: { fontFamily: 'Times-BoldItalic', fontSize: 17, color: INK, textAlign: 'center', marginBottom: 2 },
});

/**
 * The CNS department logo: a ring that is half blue, half red, with
 * "CNS" in blue and red inside (drawn, so it stays sharp when printed).
 */
function CnsLogo({ size = 58 }) {
  const c = size / 2;
  const r = c - 3.5;
  const inner = r - 5;
  return (
    <View style={{ width: size, height: size, position: 'relative' }}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ position: 'absolute', top: 0, left: 0 }}>
        <Circle cx={c} cy={c} r={r} fill="#ffffff" />
        <Path d={`M ${c} ${c - r} A ${r} ${r} 0 0 0 ${c} ${c + r}`} stroke={CNS_BLUE} strokeWidth={5} fill="none" />
        <Path d={`M ${c} ${c - r} A ${r} ${r} 0 0 1 ${c} ${c + r}`} stroke={CNS_RED} strokeWidth={5} fill="none" />
        <Path d={`M ${c} ${c - inner} A ${inner} ${inner} 0 0 0 ${c} ${c + inner}`} stroke={CNS_RED} strokeWidth={1} fill="none" />
        <Path d={`M ${c} ${c - inner} A ${inner} ${inner} 0 0 1 ${c} ${c + inner}`} stroke={CNS_BLUE} strokeWidth={1} fill="none" />
      </Svg>
      <Text
        style={{
          position: 'absolute',
          top: c - size * 0.15,
          left: 0,
          width: size,
          textAlign: 'center',
          fontFamily: 'Helvetica-Bold',
          fontSize: size * 0.3,
        }}
      >
        <Text style={{ color: CNS_BLUE }}>C</Text>
        <Text style={{ color: CNS_RED }}>N</Text>
        <Text style={{ color: CNS_BLUE }}>S</Text>
      </Text>
    </View>
  );
}

function FooterLines({ lines }) {
  if (!lines?.length) return null;
  return (
    <View style={t.footerBlock} wrap={false}>
      {lines.map((line, i) => (
        <Text key={i} style={t.footerLine}>{line}</Text>
      ))}
    </View>
  );
}

/** "16 October 2026" (dates are stored as YYYY-MM-DD). */
function longDate(value) {
  if (!value) return '';
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function columnFlex(col) {
  if (col.key === 'student_name') return 2.4;
  if (/sign/i.test(col.label)) return 1.5;
  return 1;
}

function NameCell({ student, style }) {
  const flagType = student.flag_type || '';
  return (
    <Text
      style={[
        style,
        flagType ? { textDecoration: 'line-through' } : {},
        flagType === 'discipline' ? { fontFamily: 'Helvetica-Bold' } : {},
      ]}
    >
      {String(cellValue(student, 'student_name') ?? '')}
      {flagType ? (flagType === 'academic' ? ' *' : ' **') : ''}
    </Text>
  );
}

function FlagLegend() {
  return (
    <Text style={t.legend}>
      * Flagged — low academic performance    ** Flagged — indiscipline. Flagged students are not permitted to attend.
    </Text>
  );
}

function Approvals({ approvals, signatureSrc, stampSrc, signerNames, titled }) {
  return (
    <View wrap={false}>
      {titled ? <Text style={t.approvalsTitle}>SCHOOL APPROVALS</Text> : null}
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
    </View>
  );
}

// ---------------------------------------------------------------------------
// The original plain layout
// ---------------------------------------------------------------------------

function SimpleBody({ booking, masterList, students, columns }) {
  return (
    <>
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
        {(students || []).map((s, i) => (
          <View key={s.id || i} style={styles.tableRow} wrap={false}>
            <Text style={[styles.tableCell, styles.indexCell]}>{i + 1}</Text>
            {columns.map((c) =>
              c.key === 'student_name' ? (
                <NameCell key={c.key} student={s} style={styles.tableCell} />
              ) : (
                <Text key={c.key} style={styles.tableCell}>{String(cellValue(s, c.key) ?? '')}</Text>
              )
            )}
          </View>
        ))}
      </View>
      <FlagLegend />
    </>
  );
}

// ---------------------------------------------------------------------------
// Template layouts
// ---------------------------------------------------------------------------

function Header({ layout, headerImage }) {
  const header = layout.header || {};
  if (header.kind === 'image') {
    return headerImage ? <Image src={headerImage} style={t.headerImage} /> : <TextHeader lines={header.lines} />;
  }
  if (header.kind === 'crest') {
    return (
      <View style={t.header}>
        <Image src={CREST_DATA_URI} style={t.crest} />
        <View style={t.headerText}>
          <HeaderLines lines={header.lines} />
        </View>
        {header.rightLogo === 'cns' ? <CnsLogo /> : <View style={t.side} />}
      </View>
    );
  }
  return <TextHeader lines={header.lines} />;
}

function TextHeader({ lines }) {
  if (!lines?.length) return null;
  return (
    <View style={{ alignItems: 'center', marginBottom: 10 }}>
      <HeaderLines lines={lines} />
    </View>
  );
}

function HeaderLines({ lines }) {
  return (lines || []).map((l, i) => (
    <Text key={i} style={[t[l.style] || t.line, l.underline ? { textDecoration: 'underline' } : {}]}>
      {l.text}
    </Text>
  ));
}

/** Pairs normal fields two per row; "wide" fields take a whole row. */
function fieldRows(fields) {
  const rows = [];
  let pending = null;
  for (const f of fields) {
    if (f.wide) {
      if (pending) rows.push([pending]);
      pending = null;
      rows.push([f]);
    } else if (pending) {
      rows.push([pending, f]);
      pending = null;
    } else {
      pending = f;
    }
  }
  if (pending) rows.push([pending]);
  return rows;
}

function Fields({ layout, masterList, data, participants }) {
  const fields = layout.fields || [];
  if (!fields.length) return null;
  const core = { ...masterList, departure_time: masterList?.departure_time || masterList?.function_time };
  const shown = (f) => {
    const raw = fieldValue(f, { core, data, participants });
    if (isDateSource(f.source)) return longDate(raw);
    if (f.source === 'departure_time') return formatTime12h(raw, '');
    return raw;
  };
  return (
    <View style={{ marginBottom: 6 }}>
      {fieldRows(fields).map((row, i) => (
        <View key={i} style={t.fieldRow}>
          {row.map((f) => (
            <View key={f.key} style={t.field}>
              <Text style={t.fieldLabel}>{f.label}:</Text>
              <Text style={t.fieldValue}>{shown(f)}</Text>
            </View>
          ))}
          {row.length === 1 && !row[0].wide ? <View style={t.field} /> : null}
        </View>
      ))}
    </View>
  );
}

function StudentTable({ layout, columns, students }) {
  return (
    <>
      {layout.tableTitle ? <Text style={t.tableTitle}>{layout.tableTitle}</Text> : null}
      <View style={t.table}>
        <View style={t.row} fixed>
          <Text style={[t.th, t.index]}>{layout.indexLabel || 'NO'}</Text>
          {columns.map((c) => (
            <Text key={c.key} style={[t.th, { flex: columnFlex(c) }]}>{c.label}</Text>
          ))}
        </View>
        {(students || []).map((s, i) => (
          <View key={s.id || i} style={t.row} wrap={false}>
            <Text style={[t.td, t.index]}>{i + 1}.</Text>
            {columns.map((c) =>
              c.key === 'student_name' ? (
                <NameCell key={c.key} student={s} style={[t.td, { flex: columnFlex(c) }]} />
              ) : (
                <Text key={c.key} style={[t.td, { flex: columnFlex(c) }]}>{String(cellValue(s, c.key) ?? '')}</Text>
              )
            )}
          </View>
        ))}
      </View>
      <FlagLegend />
    </>
  );
}

function SmallTable({ section, rows, offset = 0, numberedUpTo, style }) {
  return (
    <View style={[t.table, style || {}]}>
      <View style={t.row}>
        <Text style={[t.th, t.index]}>{section.indexLabel || '#'}</Text>
        {section.columns.map((c) => (
          <Text key={c.key} style={[t.th, { flex: 1 }]}>{c.label}</Text>
        ))}
      </View>
      {rows.map((r, i) => {
        const n = offset + i + 1;
        return (
          <View key={i} style={t.row} wrap={false}>
            <Text style={[t.td, t.index]}>{n <= numberedUpTo ? n : ''}</Text>
            {section.columns.map((c) => (
              <Text key={c.key} style={[t.td, { flex: 1 }]}>{r?.[c.key] || ''}</Text>
            ))}
          </View>
        );
      })}
    </View>
  );
}

function TableSection({ section, data }) {
  const stored = data?.tables?.[section.id] || [];
  const count = Math.max(section.rows || 1, stored.length);
  const rows = Array.from({ length: count }, (_, i) => stored[i] || {});

  if (section.split && count > section.split) {
    // Two side-by-side tables, as on the paper form (1–6 | 7–…)
    const left = rows.slice(0, section.split);
    const right = rows.slice(section.split);
    while (right.length < left.length) right.push({});
    return (
      <View wrap={false}>
        <Text style={t.sectionTitle}>{section.title}</Text>
        <View style={{ flexDirection: 'row' }}>
          <SmallTable section={section} rows={left} numberedUpTo={count} style={{ flex: 1 }} />
          <View style={{ width: 8 }} />
          <SmallTable section={section} rows={right} offset={section.split} numberedUpTo={count} style={{ flex: 1 }} />
        </View>
      </View>
    );
  }

  return (
    <View wrap={false}>
      <Text style={t.sectionTitle}>{section.title}</Text>
      <SmallTable section={section} rows={rows} numberedUpTo={count} />
    </View>
  );
}

function SignParts({ lines }) {
  const widths = { Name: 190, Sign: 110, Date: 90 };
  return (
    <View style={t.signLine}>
      {lines.map((label) => (
        <View key={label} style={t.signPart}>
          <Text style={t.signLabel}>{label}:</Text>
          <View style={[t.blank, { width: widths[label] || 120 }]} />
        </View>
      ))}
    </View>
  );
}

function CertifySection({ section }) {
  return (
    <View wrap={false}>
      {(section.blocks || []).map((b, i) => (
        <View key={i} style={t.certifyBlock}>
          <Text style={t.certifyTitle}>{b.title}</Text>
          {b.text ? <Text style={t.certifyText}>{b.text}</Text> : null}
          {b.lines?.length ? <SignParts lines={b.lines} /> : null}
          {b.stamp ? <View style={t.stampBox} /> : null}
        </View>
      ))}
    </View>
  );
}

function CountsSection({ section, students }) {
  const c = genderCounts(students, section.genderKey);
  return (
    <View style={t.counts} wrap={false}>
      <Text style={t.countLine}>Number of Boys: {c.boys}</Text>
      <Text style={t.countLine}>Number of Girls: {c.girls}</Text>
      <Text style={[t.countLine, { fontFamily: 'Helvetica-Bold' }]}>TOTAL: {c.total}</Text>
    </View>
  );
}

function Sections({ layout, data, students }) {
  return (layout.sections || []).map((s, i) => {
    if (s.type === 'counts') return <CountsSection key={i} section={s} students={students} />;
    if (s.type === 'table') return <TableSection key={i} section={s} data={data} />;
    if (s.type === 'certify') return <CertifySection key={i} section={s} />;
    return null;
  });
}

/**
 * headerImage: react-pdf image source of a custom template's header picture.
 */
export default function MasterListPage({
  booking,
  masterList,
  students,
  approvals,
  signatureSrc = {},
  stampSrc = {},
  signerNames = {},
  headerImage = null,
}) {
  const columns = normalizeColumns(masterList?.column_config);
  const layout = layoutOfMasterList(masterList);
  const list = students || [];

  if (isSimpleLayout(layout)) {
    return (
      <Page size="A4" style={styles.page}>
        <SimpleBody booking={booking} masterList={masterList} students={list} columns={columns} />
        <Approvals approvals={approvals} signatureSrc={signatureSrc} stampSrc={stampSrc} signerNames={signerNames} />
        <Footer />
        <PageNumber />
      </Page>
    );
  }

  const data = masterList?.template_data || {};
  const participants = list.filter((s) => !s.flag_type).length;

  return (
    <Page size="A4" style={[styles.page, { paddingTop: 30 }]}>
      <Header layout={layout} headerImage={headerImage} />
      {layout.fields?.length ? <View style={t.rule} /> : null}
      <Fields layout={layout} masterList={masterList} data={data} participants={participants} />
      <StudentTable layout={layout} columns={columns} students={list} />
      <FooterLines lines={layout.footerLines} />
      <Sections layout={layout} data={data} students={list} />
      <Approvals approvals={approvals} signatureSrc={signatureSrc} stampSrc={stampSrc} signerNames={signerNames} titled />
      <Footer />
      <PageNumber />
    </Page>
  );
}
