import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const DB_NAME = 'helix_blueprint_assets_v1';
const STORE_NAME = 'assets';
const DB_VERSION = 1;

export interface StoredBlueprintAsset {
  assetId: string;
  blob: Blob;
  mimeType: string;
  fileName: string;
  pageCount: number;
  savedAt: string;
}

export interface RenderedBlueprintPage {
  url: string;
  width: number;
  height: number;
  pageCount: number;
}

function openAssetDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'assetId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('无法打开本地图纸缓存库'));
  });
}

async function putAssetRecord(record: StoredBlueprintAsset): Promise<void> {
  const db = await openAssetDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('写入本地图纸缓存失败'));
    };
  });
}

export async function getBlueprintAsset(assetId: string): Promise<StoredBlueprintAsset | null> {
  try {
    const db = await openAssetDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(assetId);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as StoredBlueprintAsset | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return null;
  }
}

export async function deleteBlueprintAsset(assetId: string): Promise<void> {
  try {
    const db = await openAssetDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(assetId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore cleanup errors
  }
}

export function isPdfFile(file: { type?: string; name?: string }): boolean {
  return (
    file.type === 'application/pdf' ||
    Boolean(file.name && file.name.toLowerCase().endsWith('.pdf'))
  );
}

/**
 * Downscale extraordinarily huge raster images (> 3800px) cleanly so pan/zoom remains 60fps on iOS & Desktop,
 * while keeping architectural linework razor-sharp.
 */
async function optimizeRasterImageBlob(file: File): Promise<Blob> {
  if (file.type === 'image/svg+xml' || file.size <= 3.5 * 1024 * 1024) {
    return file;
  }
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 3600;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    if (scale >= 0.98) {
      bitmap.close();
      return file;
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return file;
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), outType, 0.92)
    );
    return blob ?? file;
  } catch {
    return file;
  }
}

export async function saveBlueprintAssetFromFile(
  file: File,
  existingAssetId?: string
): Promise<{
  assetId: string;
  mimeType: string;
  fileName: string;
  pageCount: number;
}> {
  const assetId =
    existingAssetId ||
    `asset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  if (isPdfFile(file)) {
    const buffer = await file.arrayBuffer();
    const loadingTask = getDocument({ data: new Uint8Array(buffer) });
    const pdf = await loadingTask.promise;
    const pageCount = Math.max(1, pdf.numPages);
    await loadingTask.destroy();

    await putAssetRecord({
      assetId,
      blob: file,
      mimeType: 'application/pdf',
      fileName: file.name || 'blueprint.pdf',
      pageCount,
      savedAt: new Date().toISOString(),
    });

    return {
      assetId,
      mimeType: 'application/pdf',
      fileName: file.name || 'blueprint.pdf',
      pageCount,
    };
  }

  const optimizedBlob = await optimizeRasterImageBlob(file);
  const mimeType = optimizedBlob.type || file.type || 'image/png';

  await putAssetRecord({
    assetId,
    blob: optimizedBlob,
    mimeType,
    fileName: file.name || 'blueprint.png',
    pageCount: 1,
    savedAt: new Date().toISOString(),
  });

  return {
    assetId,
    mimeType,
    fileName: file.name || 'blueprint.png',
    pageCount: 1,
  };
}

/**
 * Render an image or a specific page of a PDF blueprint into a crisp displayable ObjectURL.
 */
export async function renderBlueprintAssetPage(
  assetId: string,
  pageIndex = 1
): Promise<RenderedBlueprintPage | null> {
  const record = await getBlueprintAsset(assetId);
  if (!record) return null;

  if (record.mimeType === 'application/pdf' || record.fileName.toLowerCase().endsWith('.pdf')) {
    const buffer = await record.blob.arrayBuffer();
    const loadingTask = getDocument({ data: new Uint8Array(buffer) });
    const pdf = await loadingTask.promise;
    const safePage = Math.max(1, Math.min(pdf.numPages, pageIndex));
    const page = await pdf.getPage(safePage);

    const baseViewport = page.getViewport({ scale: 1 });
    const targetLongSide = 2200;
    const renderScale = Math.min(
      2.75,
      Math.max(1.25, targetLongSide / Math.max(baseViewport.width, baseViewport.height))
    );
    const viewport = page.getViewport({ scale: renderScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      await loadingTask.destroy();
      return null;
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    }).promise;

    const pageCount = pdf.numPages;
    page.cleanup();
    await loadingTask.destroy();

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!pngBlob) return null;

    return {
      url: URL.createObjectURL(pngBlob),
      width: canvas.width,
      height: canvas.height,
      pageCount,
    };
  }

  // Standard raster / SVG image
  const url = URL.createObjectURL(record.blob);
  const dims = await new Promise<{ width: number; height: number }>((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 1600, height: img.naturalHeight || 1000 });
    img.onerror = () => resolve({ width: 1600, height: 1000 });
    img.src = url;
  });

  return {
    url,
    width: dims.width,
    height: dims.height,
    pageCount: 1,
  };
}

/**
 * Generates a crisp monochrome architectural site-plan SVG asset so users can immediately
 * test pins, revision zones, camera cones, and file radar before uploading their own PDF/CAD export.
 */
export async function saveSampleMasterPlanAsset(projectName: string): Promise<{
  assetId: string;
  mimeType: string;
  fileName: string;
  pageCount: number;
}> {
  const safeTitle = (projectName || 'HELIX MASTER PLAN')
    .replace(/[<>&"']/g, '')
    .slice(0, 32);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" width="1600" height="1000">
  <defs>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#E6E6EA" stroke-width="0.8"/>
    </pattern>
    <pattern id="hatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="12" stroke="#D4D4D9" stroke-width="1.2"/>
    </pattern>
  </defs>
  <rect width="1600" height="1000" fill="#FCFCFD"/>
  <rect x="48" y="48" width="1504" height="904" fill="url(#grid)" stroke="#26262A" stroke-width="1.5"/>
  <!-- Outer site boundary -->
  <polygon points="140,150 1390,130 1440,820 180,850" fill="none" stroke="#52525B" stroke-width="1.5" stroke-dasharray="10 6"/>
  <!-- Landscape courtyard & water court -->
  <rect x="520" y="340" width="420" height="260" fill="url(#hatch)" stroke="#71717A" stroke-width="1.2"/>
  <rect x="595" y="405" width="270" height="130" fill="#F4F4F7" stroke="#52525B" stroke-width="1.1"/>
  <text x="730" y="474" text-anchor="middle" font-family="monospace" font-size="14" fill="#71717A" letter-spacing="3">CENTRAL COURTYARD</text>
  <!-- North Main Tower -->
  <g stroke="#18181B" stroke-width="2.2" fill="#FFFFFF">
    <rect x="260" y="210" width="520" height="110"/>
    <line x1="360" y1="210" x2="360" y2="320" stroke-width="1"/>
    <line x1="480" y1="210" x2="480" y2="320" stroke-width="1"/>
    <line x1="620" y1="210" x2="620" y2="320" stroke-width="1"/>
  </g>
  <text x="520" y="270" text-anchor="middle" font-family="monospace" font-size="15" fill="#27272A" letter-spacing="3">NORTH GALLERY WING</text>
  <!-- East Pavilion -->
  <g stroke="#18181B" stroke-width="2.2" fill="#FFFFFF">
    <rect x="980" y="240" width="290" height="430"/>
    <line x1="980" y1="380" x2="1270" y2="380" stroke-width="1"/>
    <line x1="980" y1="530" x2="1270" y2="530" stroke-width="1"/>
  </g>
  <text x="1125" y="458" text-anchor="middle" font-family="monospace" font-size="15" fill="#27272A" letter-spacing="3">EAST PAVILION</text>
  <!-- West Entry Canopy -->
  <g stroke="#18181B" stroke-width="2" fill="#F8F8FA">
    <rect x="230" y="410" width="210" height="290"/>
    <line x1="230" y1="555" x2="440" y2="555" stroke-width="1" stroke-dasharray="4 4"/>
  </g>
  <text x="335" y="545" text-anchor="middle" font-family="monospace" font-size="13" fill="#27272A" letter-spacing="2">WEST ENTRY</text>
  <text x="335" y="568" text-anchor="middle" font-family="monospace" font-size="11" fill="#71717A" letter-spacing="2">CANOPY PLAZA</text>
  <!-- South Arrival Promenade -->
  <path d="M 320 760 L 1220 760" stroke="#71717A" stroke-width="1.4"/>
  <path d="M 320 788 L 1220 788" stroke="#A1A1AA" stroke-width="1" stroke-dasharray="6 4"/>
  <text x="770" y="746" text-anchor="middle" font-family="monospace" font-size="12" fill="#71717A" letter-spacing="4">SOUTH ARRIVAL AXIS</text>
  <!-- Axis callouts -->
  <g font-family="monospace" font-size="12" fill="#71717A">
    <circle cx="260" cy="110" r="14" fill="#FFFFFF" stroke="#71717A"/>
    <text x="260" y="114" text-anchor="middle">A</text>
    <circle cx="780" cy="110" r="14" fill="#FFFFFF" stroke="#71717A"/>
    <text x="780" y="114" text-anchor="middle">B</text>
    <circle cx="1270" cy="110" r="14" fill="#FFFFFF" stroke="#71717A"/>
    <text x="1270" y="114" text-anchor="middle">C</text>
  </g>
  <!-- North arrow & Title block -->
  <g transform="translate(1430, 115)">
    <circle cx="0" cy="0" r="24" fill="#FFFFFF" stroke="#27272A" stroke-width="1.2"/>
    <polygon points="0,-17 6,6 0,2 -6,6" fill="#27272A"/>
    <text x="0" y="42" text-anchor="middle" font-family="monospace" font-size="12" fill="#27272A">N</text>
  </g>
  <g transform="translate(1150, 865)">
    <rect x="0" y="0" width="370" height="62" fill="#FFFFFF" stroke="#27272A" stroke-width="1.2"/>
    <text x="16" y="25" font-family="monospace" font-size="13" font-weight="600" fill="#18181B">${safeTitle}</text>
    <text x="16" y="46" font-family="monospace" font-size="11" fill="#71717A">MASTER PLAN · SCALE 1:500 · SAMPLE SHEET</text>
  </g>
</svg>`;

  const blob = new Blob([svg], { type: 'image/svg+xml' });
  const assetId = `asset_sample_${Date.now().toString(36)}`;
  await putAssetRecord({
    assetId,
    blob,
    mimeType: 'image/svg+xml',
    fileName: `${safeTitle || 'master-plan'}-sample.svg`,
    pageCount: 1,
    savedAt: new Date().toISOString(),
  });

  return {
    assetId,
    mimeType: 'image/svg+xml',
    fileName: `${safeTitle || 'master-plan'}-sample.svg`,
    pageCount: 1,
  };
}
