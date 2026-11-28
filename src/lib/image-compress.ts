"use client";

export interface CompressImageOptions {
  maxDimension?: number;
  quality?: number;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Compresses and resizes an image File on the client before upload.
 * Always returns the original File if compression fails or doesn't reduce size.
 */
export async function compressImageFile(
  file: File,
  options: CompressImageOptions = {}
): Promise<File> {
  if (typeof window === "undefined") return file;
  if (!file.type.startsWith("image/") || file.type === "image/gif") {
    return file;
  }

  const maxDimension = options.maxDimension ?? 1280;
  const quality = options.quality ?? 0.82;

  let bitmap: ImageBitmap | null = null;
  try {
    let srcWidth = 0;
    let srcHeight = 0;
    let drawable: CanvasImageSource;

    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(file);
      srcWidth = bitmap.width;
      srcHeight = bitmap.height;
      drawable = bitmap;
    } else {
      const img = await loadImageElement(file);
      srcWidth = img.naturalWidth;
      srcHeight = img.naturalHeight;
      drawable = img;
    }

    if (!srcWidth || !srcHeight) return file;

    const longestSide = Math.max(srcWidth, srcHeight);
    const scale = longestSide > maxDimension ? maxDimension / longestSide : 1;
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    // If no resize needed and already very small (< 120 KB), keep original
    if (scale === 1 && file.size <= 120 * 1024) {
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.drawImage(drawable, 0, 0, targetWidth, targetHeight);

    // Prefer WebP for smaller size, fallback to JPEG
    let blob = await canvasToBlob(canvas, "image/webp", quality);
    let outputMime = "image/webp";
    let outputExt = "webp";

    if (!blob || blob.type !== "image/webp") {
      blob = await canvasToBlob(canvas, "image/jpeg", quality);
      outputMime = "image/jpeg";
      outputExt = "jpg";
    }

    if (!blob || blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
    return new File([blob], `${baseName}.${outputExt}`, {
      type: outputMime,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    bitmap?.close();
  }
}
