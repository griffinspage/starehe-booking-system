// lib/masterListTemplates.js
// Server-only helpers for master list templates (see utils/masterListTemplates).

import {
  customTemplateId,
  getBuiltinTemplate,
  isValidTemplateKey,
  sanitizeStoredLayout,
} from '@/utils/masterListTemplates';

export const TEMPLATE_BUCKET = 'templates';

/** Browser-safe form of a stored custom template row. */
export function publicCustomTemplate(row) {
  const layout = sanitizeStoredLayout(row.layout) || {};
  return {
    key: `custom:${row.id}`,
    id: row.id,
    name: row.name,
    description: layout.description || 'Added from a picture.',
    layout: {
      ...layout,
      key: `custom:${row.id}`,
      name: row.name,
      header: { ...(layout.header || {}), kind: row.image_path ? 'image' : 'text' },
    },
    imageUrl: row.image_path ? `/api/master-list/templates/${row.id}/image` : null,
    createdAt: row.created_at,
  };
}

/**
 * The layout snapshot to store for a template key, or { error }.
 * `client` is the signed-in user's Supabase client, so RLS decides whether
 * they may use a custom template. A template that was removed can still be
 * kept by a list that already used it (`currentKey`).
 */
export async function resolveTemplateSnapshot(client, key, { currentKey = null } = {}) {
  if (!isValidTemplateKey(key)) return { error: "That form template isn't available." };

  const builtin = getBuiltinTemplate(key);
  if (builtin) return { snapshot: { key: builtin.key, name: builtin.name } };

  const id = customTemplateId(key);
  const { data: row, error } = await client
    .from('master_list_templates')
    .select('id, name, layout, image_path, deleted_at')
    .eq('id', id)
    .maybeSingle();
  if (error) return { error: "That form template isn't available.", cause: error };
  if (!row || (row.deleted_at && currentKey !== key)) return { error: "That form template isn't available." };

  const layout = sanitizeStoredLayout(row.layout) || {};
  return {
    snapshot: {
      ...layout,
      key,
      name: row.name,
      header: {
        ...(layout.header || {}),
        kind: row.image_path ? 'image' : 'text',
        templateId: row.image_path ? row.id : undefined,
      },
    },
  };
}

/**
 * The header picture of a master list's custom template, as a react-pdf
 * image source, or null. Only used when the template belongs to the patron
 * who owns the booking (defence in depth: the snapshot is server-written).
 */
export async function templateHeaderImage(admin, masterList, booking) {
  const id = masterList?.template?.header?.templateId;
  if (!id || !booking?.club_patron_id) return null;
  const { data: row } = await admin
    .from('master_list_templates')
    .select('owner_id, image_path')
    .eq('id', id)
    .maybeSingle();
  if (!row?.image_path || row.owner_id !== booking.club_patron_id) return null;
  const { data: file, error } = await admin.storage.from(TEMPLATE_BUCKET).download(row.image_path);
  if (error || !file) {
    console.error('Template header picture could not be read:', error);
    return null;
  }
  return { data: Buffer.from(await file.arrayBuffer()), format: 'png' };
}

/** Checks a PNG upload: signature, size and dimensions. Returns { width, height } or null. */
export function checkPng(buffer, { maxBytes = 2 * 1024 * 1024, maxSide = 4000 } = {}) {
  if (!buffer || buffer.length < 33 || buffer.length > maxBytes) return null;
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!sig.every((b, i) => buffer[i] === b)) return null;
  if (buffer.toString('ascii', 12, 16) !== 'IHDR') return null;
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (!width || !height || width > maxSide || height > maxSide) return null;
  return { width, height };
}

/** Checks a JPEG upload by its first bytes and size. */
export function isJpeg(buffer, { maxBytes = 4 * 1024 * 1024 } = {}) {
  return !!buffer && buffer.length > 3 && buffer.length <= maxBytes && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
}
