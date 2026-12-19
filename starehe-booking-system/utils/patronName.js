// utils/patronName.js
// The patron-in-charge's real name, if they have given one.
// Older accounts were created without a name, so the sign-up trigger copied
// the club name into users.full_name (and left club_patrons.patron_name
// empty). Those placeholders must never be shown as a person's name.

export function realPatronName({ patronName, fullName, clubName } = {}) {
  const clean = (v) => (typeof v === 'string' ? v.trim() : '');
  const patron = clean(patronName);
  if (patron) return patron;
  const full = clean(fullName);
  if (!full || full.toLowerCase() === 'user') return null;
  if (clean(clubName) && full.toLowerCase() === clean(clubName).toLowerCase()) return null;
  return full;
}
