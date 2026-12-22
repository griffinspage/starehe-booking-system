// lib/signatures.js
// Server-only: stores one signature image for one signing act.
//
// The signer either drew it (a PNG File from the form) or chose their saved
// signature. Either way the document gets its OWN copy in the private
// "signatures" bucket, so replacing or deleting the saved signature later
// never changes documents that were already signed.
//
// The signer may also apply their saved office stamp (form field
// `${prefix}Stamp` = '1'); the stamp is copied the same way and stored on
// the same signatures row (stamp_path).

export class SignatureError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const STAMP_SETUP_MESSAGE = 'Stamps need database migration 06. Ask the administrator to run it, or sign without the stamp.';

/** Reads the signer's choice from form fields `${prefix}Source`, `${prefix}` and `${prefix}Stamp`. */
export function readSignatureChoice(formData, prefix = 'signature') {
  const source = formData.get(`${prefix}Source`) === 'saved' ? 'saved' : 'drawn';
  const file = formData.get(prefix);
  const hasFile = file && typeof file === 'object' && typeof file.arrayBuffer === 'function' && file.size > 0;
  const stamp = formData.get(`${prefix}Stamp`) === '1';
  return { source, file: hasFile ? file : null, present: source === 'saved' || hasFile, stamp };
}

/** Copies the signer's saved stamp for this document. Returns its storage path. */
async function copySavedStamp(admin, userId, folder, name) {
  const { data: signer, error } = await admin.from('users').select('*').eq('id', userId).single();
  if (error) throw error;
  if (!('saved_stamp_path' in (signer || {}))) throw new SignatureError(STAMP_SETUP_MESSAGE, 503);
  if (!signer.saved_stamp_path) {
    throw new SignatureError('You have no saved stamp. Save one under Signature & Stamp, or sign without it.');
  }
  const { data: file, error: downloadError } = await admin.storage.from('signatures').download(signer.saved_stamp_path);
  if (downloadError || !file) throw new Error('Your saved stamp could not be read. Try again, or sign without it.');

  const path = `${folder}/${name}-stamp-${Date.now()}.png`;
  const { error: uploadError } = await admin.storage
    .from('signatures')
    .upload(path, Buffer.from(await file.arrayBuffer()), { contentType: 'image/png' });
  if (uploadError) throw uploadError;
  return path;
}

/**
 * Saves the image and inserts a `signatures` row. Returns { id, storagePath }.
 *   choice:     from readSignatureChoice
 *   folder:     storage folder (the booking id)
 *   name:       file name stem, e.g. "welfare_head-requisition"
 *   approvalId: the approval this signature belongs to (null for the kitchen)
 */
export async function storeSignature(admin, { choice, userId, signerRole, folder, name, approvalId = null }) {
  let bytes;

  if (choice.source === 'saved') {
    const { data: signer } = await admin.from('users').select('saved_signature_path').eq('id', userId).single();
    if (!signer?.saved_signature_path) {
      throw new SignatureError('You have no saved signature. Save one under My Signature, or sign by hand.');
    }
    const { data: savedFile, error } = await admin.storage.from('signatures').download(signer.saved_signature_path);
    if (error || !savedFile) throw new Error('Your saved signature could not be read. Please sign by hand.');
    bytes = Buffer.from(await savedFile.arrayBuffer());
  } else {
    if (!choice.file) throw new SignatureError('A signature is required.');
    if (choice.file.size > 1024 * 1024) throw new SignatureError('That signature image is too large.');
    bytes = Buffer.from(await choice.file.arrayBuffer());
    // PNG files start with these 8 bytes.
    const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (!PNG.every((b, i) => bytes[i] === b)) throw new SignatureError('The signature must be a PNG image.');
  }

  const stampPath = choice.stamp ? await copySavedStamp(admin, userId, folder, name) : null;

  const storagePath = `${folder}/${name}-${Date.now()}.png`;
  const { error: uploadError } = await admin.storage
    .from('signatures')
    .upload(storagePath, bytes, { contentType: 'image/png' });
  if (uploadError) throw uploadError;

  const { data: row, error: insertError } = await admin
    .from('signatures')
    .insert({
      approval_id: approvalId,
      signer_id: userId,
      signer_role: signerRole,
      storage_path: storagePath,
      ...(stampPath ? { stamp_path: stampPath } : {}),
    })
    .select('id')
    .single();
  if (insertError) {
    if (stampPath && ['42703', 'PGRST204'].includes(insertError.code)) throw new SignatureError(STAMP_SETUP_MESSAGE, 503);
    throw insertError;
  }

  return { id: row.id, storagePath, stampPath };
}
