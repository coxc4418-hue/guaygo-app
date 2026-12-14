// Photos are re-encoded on the device: this strips metadata (incl. GPS), fixes
// orientation and keeps them small enough to live inside Firestore documents.

let webpOk: boolean | null = null;
function supportsWebp() {
  if (webpOk === null) {
    const c = document.createElement("canvas");
    c.width = c.height = 2;
    webpOk = c.toDataURL("image/webp").startsWith("data:image/webp");
  }
  return webpOk;
}

async function load(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function draw(img: HTMLImageElement, w: number, h: number, crop?: { sx: number; sy: number; sw: number; sh: number }) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  if (crop) ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
  else ctx.drawImage(img, 0, 0, w, h);
  return c;
}

function encode(c: HTMLCanvasElement, maxBytes: number, quality = 0.8) {
  const type = supportsWebp() ? "image/webp" : "image/jpeg";
  let q = quality;
  let out = c.toDataURL(type, q);
  while (out.length > maxBytes && q > 0.35) {
    q -= 0.08;
    out = c.toDataURL(type, q);
  }
  return out;
}

function fit(img: HTMLImageElement, max: number) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  return { w: Math.round(img.naturalWidth * s), h: Math.round(img.naturalHeight * s) };
}

function square(img: HTMLImageElement, size: number) {
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  return draw(img, size, size, { sx: (img.naturalWidth - side) / 2, sy: (img.naturalHeight - side) / 2, sw: side, sh: side });
}

/** Full photo (≤ ~600 KB) + square thumbnail (≤ ~45 KB) as data URLs. */
export async function missionPhoto(blob: Blob) {
  const img = await load(blob);
  const { w, h } = fit(img, 1280);
  const full = encode(draw(img, w, h), 620_000, 0.78);
  const thumb = encode(square(img, 360), 45_000, 0.7);
  return { full, thumb };
}

export async function chatPhoto(blob: Blob) {
  const img = await load(blob);
  const { w, h } = fit(img, 1080);
  return encode(draw(img, w, h), 560_000, 0.75);
}

export async function avatarPhoto(blob: Blob, size = 192) {
  const img = await load(blob);
  return encode(square(img, size), 60_000, 0.8);
}

export async function logoPhoto(blob: Blob) {
  const img = await load(blob);
  return encode(square(img, 256), 100_000, 0.85);
}
