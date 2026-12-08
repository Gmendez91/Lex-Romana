import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getSupabaseAdmin } from './supabaseClient.ts';

export const STORAGE_ROOT = process.env.VERCEL
  ? path.join('/tmp', 'lex_romana_storage')
  : path.resolve(process.cwd(), 'storage');
export const COVERS_DIR = path.join(STORAGE_ROOT, 'covers');
export const PRIVATE_PDFS_DIR = path.join(STORAGE_ROOT, 'private_pdfs');

fs.mkdirSync(COVERS_DIR, { recursive: true });
fs.mkdirSync(PRIVATE_PDFS_DIR, { recursive: true });

export function validateImageBuffer(buffer: Buffer): { valid: boolean; ext: string; mime: string } {
  if (buffer.length < 12) return { valid: false, ext: '', mime: '' };
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { valid: true, ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { valid: true, ext: 'png', mime: 'image/png' };
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { valid: true, ext: 'webp', mime: 'image/webp' };
  }
  return { valid: false, ext: '', mime: '' };
}

export function validatePdfBuffer(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

export function resolveSafeCoverPath(filename: string): string | null {
  const safeName = path.basename(filename);
  const resolved = path.resolve(COVERS_DIR, safeName);
  if (!resolved.startsWith(COVERS_DIR + path.sep)) return null;
  return resolved;
}

export function resolveSafePdfPath(filename: string): string | null {
  const safeName = path.basename(filename);
  const resolved = path.resolve(PRIVATE_PDFS_DIR, safeName);
  if (!resolved.startsWith(PRIVATE_PDFS_DIR + path.sep)) return null;
  return resolved;
}

export async function saveCoverFile(buffer: Buffer): Promise<{
  filename: string;
  publicUrl: string;
  storageBackend: 'supabase' | 'local';
}> {
  const check = validateImageBuffer(buffer);
  if (!check.valid) {
    throw new Error('Formato de portada inválido. Solo se admiten imágenes JPG, PNG o WEBP.');
  }

  const filename = `${crypto.randomUUID()}.${check.ext}`;
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { error } = await supabase.storage
      .from('book-covers')
      .upload(filename, buffer, { contentType: check.mime, upsert: false });
    if (error) {
      throw new Error(`Error al subir portada a Supabase Storage: ${error.message}`);
    }
    const { data } = supabase.storage.from('book-covers').getPublicUrl(filename);
    return {
      filename,
      publicUrl: data.publicUrl,
      storageBackend: 'supabase',
    };
  }

  const target = resolveSafeCoverPath(filename);
  if (!target) throw new Error('Ruta de portada inválida.');
  fs.writeFileSync(target, buffer);

  return {
    filename,
    publicUrl: `/uploads/covers/${filename}`,
    storageBackend: 'local',
  };
}

export async function savePrivatePdfFile(buffer: Buffer): Promise<{
  filename: string;
  sizeBytes: number;
  storageBackend: 'supabase' | 'local';
}> {
  if (!validatePdfBuffer(buffer)) {
    throw new Error('El archivo adjunto no corresponde a un documento PDF válido (%PDF).');
  }

  const filename = `${crypto.randomUUID()}.pdf`;
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { error } = await supabase.storage
      .from('legal-pdfs')
      .upload(filename, buffer, { contentType: 'application/pdf', upsert: false });
    if (error) {
      throw new Error(`Error al subir PDF privado a Supabase Storage: ${error.message}`);
    }
    return {
      filename,
      sizeBytes: buffer.length,
      storageBackend: 'supabase',
    };
  }

  const target = resolveSafePdfPath(filename);
  if (!target) throw new Error('Ruta de PDF inválida.');
  fs.writeFileSync(target, buffer);

  return {
    filename,
    sizeBytes: buffer.length,
    storageBackend: 'local',
  };
}

export async function deleteStoredCover(filename: string | null | undefined): Promise<void> {
  if (!filename) return;
  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase.storage.from('book-covers').remove([path.basename(filename)]);
  }
  const target = resolveSafeCoverPath(filename);
  if (target && fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
}

export async function deleteStoredPdf(filename: string | null | undefined): Promise<void> {
  if (!filename) return;
  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase.storage.from('legal-pdfs').remove([path.basename(filename)]);
  }
  const target = resolveSafePdfPath(filename);
  if (target && fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
}
