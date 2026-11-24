import { api } from "@/lib/api/client";
import type { PresignResponse } from "@/lib/types";

const MAX_WIDTH = 2000;
const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp", "image/avif"];

/** Downscale to <= 2000px wide and re-encode as WebP in the browser. */
export async function compressToWebp(file: File, quality = 0.82): Promise<Blob> {
  if (!ACCEPTED.includes(file.type) && !file.type.startsWith("image/")) {
    throw new Error("Unsupported file type");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_WIDTH / bitmap.width);
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not supported in this browser");
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));
    // Safari < 16 can't encode WebP and falls back to PNG; keep the original if that's smaller.
    if (!blob || blob.type !== "image/webp") return file;
    return blob.size < file.size ? blob : file;
  } finally {
    bitmap.close();
  }
}

/** Compress, presign through the BFF, then PUT straight to Cloudflare R2. Returns the public URL. */
export async function uploadImage(file: File): Promise<string> {
  const blob = await compressToWebp(file);
  const contentType = blob.type || file.type;
  if (!ACCEPTED.includes(contentType)) throw new Error("Only JPEG, PNG, WebP or AVIF images are allowed");
  if (blob.size > MAX_BYTES) throw new Error("Image is larger than 5 MB even after compression");

  const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
  const filename = contentType === "image/webp" ? `${baseName}.webp` : file.name;

  const presign = await api<PresignResponse>("/media/presign", {
    method: "POST",
    body: { filename, content_type: contentType, size: blob.size },
  });

  const put = await fetch(presign.upload_url, { method: "PUT", headers: presign.headers, body: blob });
  if (!put.ok) throw new Error(`Upload to storage failed (${put.status})`);
  return presign.public_url;
}
