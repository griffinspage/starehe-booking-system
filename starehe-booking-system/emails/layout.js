// emails/layout.js
// Shared shell for the system's emails. Every value placed in the HTML goes
// through escapeHtml so a function or club name can't inject markup.

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** rows: [[label, value, { mono }?]] */
export function emailHtml({ schoolName, greeting, intro, rows = [], outro, signOff = 'Student Welfare Office' }) {
  const table = rows
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(
      ([label, value, opts]) =>
        `<tr><td style="color:#5b6472;padding:6px 12px 6px 0;vertical-align:top;white-space:nowrap;">${escapeHtml(label)}</td>` +
        `<td style="font-weight:600;padding:6px 0;${opts?.mono ? 'font-family:monospace;' : ''}">${escapeHtml(value)}</td></tr>`
    )
    .join('');

  return `
  <div style="font-family:Arial,Helvetica,sans-serif;color:#0b1220;max-width:560px;margin:0 auto;">
    <div style="background:#0245A5;padding:22px 24px;border-radius:12px 12px 0 0;">
      <p style="color:#ffffff;font-size:16px;font-weight:700;margin:0;">${escapeHtml(schoolName)}</p>
      <p style="color:#dbe5f5;font-size:12px;margin:4px 0 0;">${escapeHtml(signOff)}</p>
    </div>
    <div style="border:1px solid #e2e6ec;border-top:none;padding:24px;border-radius:0 0 12px 12px;font-size:14px;line-height:1.55;">
      <p style="margin:0 0 12px;">${escapeHtml(greeting)}</p>
      <p style="margin:0 0 12px;">${intro}</p>
      ${table ? `<table style="width:100%;margin:12px 0 16px;font-size:14px;border-collapse:collapse;">${table}</table>` : ''}
      ${outro ? `<p style="margin:0 0 12px;">${outro}</p>` : ''}
      <p style="margin:24px 0 0;">Regards,<br/>${escapeHtml(signOff)}</p>
    </div>
  </div>`;
}
