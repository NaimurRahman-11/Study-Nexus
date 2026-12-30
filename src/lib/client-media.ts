"use client";

import { PDFDocument } from "pdf-lib";

export interface PreparedPageFile {
  blob: Blob;
  mimeType: string;
  fileExtension: string;
  pageOffset: number; // 0-indexed relative to uploaded file
  label: string;
}

/**
 * Compresses phone photos & screenshots client-side so Supabase 1 GB free storage
 * holds thousands of pages AND Gemini OCR remains razor sharp.
 */
export async function compressImageFile(
  file: File,
  maxDimension = 1600,
  quality = 0.82
): Promise<PreparedPageFile> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Could not initialize canvas for image compression.");
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const webpBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/webp", quality)
  );

  if (webpBlob && webpBlob.size > 0) {
    return {
      blob: webpBlob,
      mimeType: "image/webp",
      fileExtension: "webp",
      pageOffset: 0,
      label: file.name,
    };
  }

  const jpegBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/jpeg", quality)
  );
  if (!jpegBlob) {
    throw new Error("Failed to compress image.");
  }
  return {
    blob: jpegBlob,
    mimeType: "image/jpeg",
    fileExtension: "jpg",
    pageOffset: 0,
    label: file.name,
  };
}

/**
 * Splits a chapter PDF (1-30 pages recommended) into single-page PDF blobs client-side
 * so every page gets an exact printed page number and respects free-tier rate limits.
 */
export async function splitPdfIntoPages(
  file: File,
  maxPages = 40
): Promise<PreparedPageFile[]> {
  const bytes = await file.arrayBuffer();
  const srcPdf = await PDFDocument.load(bytes);
  const total = srcPdf.getPageCount();
  if (total > maxPages) {
    throw new Error(
      `This PDF has ${total} pages. On the free tier, please upload chapters of up to ${maxPages} pages at a time.`
    );
  }

  const out: PreparedPageFile[] = [];
  for (let i = 0; i < total; i++) {
    const single = await PDFDocument.create();
    const [copied] = await single.copyPages(srcPdf, [i]);
    single.addPage(copied);
    const singleBytes = await single.save();
    const blob = new Blob([new Uint8Array(singleBytes)], { type: "application/pdf" });
    out.push({
      blob,
      mimeType: "application/pdf",
      fileExtension: "pdf",
      pageOffset: i,
      label: `${file.name} (PDF p. ${i + 1})`,
    });
  }
  return out;
}

export async function prepareUploadFiles(files: File[]): Promise<PreparedPageFile[]> {
  const results: PreparedPageFile[] = [];
  let runningOffset = 0;

  for (const file of files) {
    if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      const pages = await splitPdfIntoPages(file);
      for (const p of pages) {
        results.push({ ...p, pageOffset: runningOffset });
        runningOffset += 1;
      }
    } else if (file.type.startsWith("image/")) {
      const compressed = await compressImageFile(file);
      results.push({ ...compressed, pageOffset: runningOffset });
      runningOffset += 1;
    } else {
      throw new Error(`Unsupported file type: ${file.name}. Upload PDF, JPG, PNG, or WebP.`);
    }
  }
  return results;
}
