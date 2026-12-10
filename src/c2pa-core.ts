// C2PA (Content Credentials) detection and removal at the byte level.
//
// JPEG: C2PA manifests live in APP11 (0xFFEB) segments carrying a JUMBF
// box whose descriptor label is "c2pa" (JPEG XT / JUMBF embedding).
// PNG: C2PA manifests live in the "caBX" ancillary chunk (JUMBF payload);
// some writers also reference the manifest from an XMP text chunk.
//
// Removal is a structural edit only: image data is copied byte-for-byte,
// so pixels, dimensions, and quality are unchanged. Pure functions over
// Uint8Array so they can be unit-tested outside the browser.

export interface C2paFinding {
  kind: "jpeg-app11-jumbf" | "png-cabx" | "png-xmp-c2pa";
  offset: number;
  bytes: number;
  detail: string;
}

export interface C2paReport {
  format: "jpeg" | "png" | "unsupported";
  findings: C2paFinding[];
  hasC2pa: boolean;
  removedBytes: number;
  output: Uint8Array | null;
  verifiedClean: boolean;
  error: string | null;
}

function asciiAt(data: Uint8Array, offset: number, length: number): string {
  let out = "";
  for (let i = 0; i < length && offset + i < data.length; i++) {
    out += String.fromCharCode(data[offset + i]);
  }
  return out;
}

function containsAscii(data: Uint8Array, start: number, end: number, needle: string): boolean {
  const n = needle.length;
  outer: for (let i = start; i + n <= end; i++) {
    for (let j = 0; j < n; j++) {
      if (data[i + j] !== needle.charCodeAt(j)) continue outer;
    }
    return true;
  }
  return false;
}

// ---------- JPEG ----------

interface JpegSegment {
  marker: number;
  start: number; // offset of 0xFF
  end: number; // offset just past the segment
  payloadStart: number;
  payloadEnd: number;
}

function parseJpegSegments(data: Uint8Array): { segments: JpegSegment[]; scanStart: number } | null {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return null;
  const segments: JpegSegment[] = [];
  let pos = 2;
  while (pos + 1 < data.length) {
    if (data[pos] !== 0xff) return null;
    let markerPos = pos;
    // Skip padding 0xFF bytes before the marker code.
    while (markerPos + 1 < data.length && data[markerPos + 1] === 0xff) markerPos++;
    if (markerPos + 1 >= data.length) return null;
    const marker = data[markerPos + 1];
    if (marker === 0xda) {
      // Start of scan: entropy-coded data follows; copy the rest verbatim.
      return { segments, scanStart: markerPos };
    }
    if (marker === 0xd9) return { segments, scanStart: markerPos };
    if (marker >= 0xd0 && marker <= 0xd7) {
      // Standalone RSTn markers have no length field (only inside scans).
      pos = markerPos + 2;
      continue;
    }
    if (markerPos + 3 >= data.length) return null;
    const length = (data[markerPos + 2] << 8) | data[markerPos + 3];
    if (length < 2) return null;
    const end = markerPos + 2 + length;
    if (end > data.length) return null;
    segments.push({
      marker,
      start: markerPos,
      end,
      payloadStart: markerPos + 4,
      payloadEnd: end,
    });
    pos = end;
  }
  return { segments, scanStart: data.length };
}

function isC2paApp11(data: Uint8Array, seg: JpegSegment): boolean {
  if (seg.marker !== 0xeb) return false; // APP11
  // JUMBF in APP11: 'JP' common identifier, then box type 'jumb' whose
  // descriptor box carries the label 'c2pa'. Accept either the explicit
  // jumb box or a c2pa label inside the segment payload.
  const hasJumb = containsAscii(data, seg.payloadStart, seg.payloadEnd, "jumb");
  const hasC2pa = containsAscii(data, seg.payloadStart, seg.payloadEnd, "c2pa");
  return hasC2pa && (hasJumb || asciiAt(data, seg.payloadStart, 2) === "JP");
}

function processJpeg(data: Uint8Array): C2paReport {
  const parsed = parseJpegSegments(data);
  if (!parsed) {
    return {
      format: "jpeg", findings: [], hasC2pa: false, removedBytes: 0,
      output: null, verifiedClean: false,
      error: "This JPEG could not be parsed safely, so nothing was changed.",
    };
  }
  const findings: C2paFinding[] = [];
  const drop = new Set<JpegSegment>();
  for (const seg of parsed.segments) {
    if (isC2paApp11(data, seg)) {
      drop.add(seg);
      findings.push({
        kind: "jpeg-app11-jumbf",
        offset: seg.start,
        bytes: seg.end - seg.start,
        detail: `APP11 JUMBF segment carrying a C2PA manifest (${seg.end - seg.start} bytes)`,
      });
    }
  }
  if (findings.length === 0) {
    return {
      format: "jpeg", findings, hasC2pa: false, removedBytes: 0,
      output: data, verifiedClean: true, error: null,
    };
  }
  const parts: Uint8Array[] = [data.subarray(0, 2)];
  let cursor = 2;
  for (const seg of parsed.segments) {
    if (seg.start > cursor) parts.push(data.subarray(cursor, seg.start));
    if (!drop.has(seg)) parts.push(data.subarray(seg.start, seg.end));
    cursor = seg.end;
  }
  parts.push(data.subarray(cursor));
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const output = new Uint8Array(total);
  let at = 0;
  for (const p of parts) { output.set(p, at); at += p.length; }
  const removedBytes = data.length - output.length;
  const recheck = parseJpegSegments(output);
  const verifiedClean = !!recheck && !recheck.segments.some((s) => isC2paApp11(output, s));
  return {
    format: "jpeg", findings, hasC2pa: true, removedBytes,
    output, verifiedClean, error: null,
  };
}

// ---------- PNG ----------

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function isPng(data: Uint8Array): boolean {
  return data.length > 8 && PNG_SIGNATURE.every((b, i) => data[i] === b);
}

function processPng(data: Uint8Array): C2paReport {
  const findings: C2paFinding[] = [];
  const keep: Uint8Array[] = [data.subarray(0, 8)];
  let pos = 8;
  let sawIend = false;
  while (pos + 8 <= data.length) {
    const length = (data[pos] << 24) | (data[pos + 1] << 16) | (data[pos + 2] << 8) | data[pos + 3];
    const type = asciiAt(data, pos + 4, 4);
    const chunkEnd = pos + 12 + length;
    if (length < 0 || chunkEnd > data.length) {
      return {
        format: "png", findings: [], hasC2pa: false, removedBytes: 0,
        output: null, verifiedClean: false,
        error: "This PNG has a malformed chunk layout, so nothing was changed.",
      };
    }
    const dataStart = pos + 8;
    const dataEnd = pos + 8 + length;
    let dropChunk = false;
    if (type === "caBX") {
      dropChunk = true;
      findings.push({
        kind: "png-cabx", offset: pos, bytes: chunkEnd - pos,
        detail: `caBX chunk carrying a C2PA JUMBF manifest (${chunkEnd - pos} bytes)`,
      });
    } else if (
      (type === "iTXt" || type === "zTXt" || type === "tEXt") &&
      containsAscii(data, dataStart, dataEnd, "c2pa")
    ) {
      // XMP/text chunks that embed C2PA assertions or manifest references.
      dropChunk = true;
      findings.push({
        kind: "png-xmp-c2pa", offset: pos, bytes: chunkEnd - pos,
        detail: `${type} text chunk containing C2PA data (${chunkEnd - pos} bytes)`,
      });
    }
    if (!dropChunk) keep.push(data.subarray(pos, chunkEnd));
    if (type === "IEND") { sawIend = true; pos = chunkEnd; break; }
    pos = chunkEnd;
  }
  if (!sawIend) {
    return {
      format: "png", findings: [], hasC2pa: false, removedBytes: 0,
      output: null, verifiedClean: false,
      error: "This PNG has no IEND chunk, so nothing was changed.",
    };
  }
  if (pos < data.length) keep.push(data.subarray(pos));
  const total = keep.reduce((sum, p) => sum + p.length, 0);
  const output = new Uint8Array(total);
  let at = 0;
  for (const p of keep) { output.set(p, at); at += p.length; }
  const removedBytes = data.length - output.length;
  const verifiedClean = findings.length === 0 || !containsAscii(output, 0, output.length, "caBX");
  return {
    format: "png", findings, hasC2pa: findings.length > 0, removedBytes,
    output, verifiedClean, error: null,
  };
}

// ---------- entry ----------

export function processC2pa(data: Uint8Array): C2paReport {
  if (data.length >= 2 && data[0] === 0xff && data[1] === 0xd8) return processJpeg(data);
  if (isPng(data)) return processPng(data);
  return {
    format: "unsupported", findings: [], hasC2pa: false, removedBytes: 0,
    output: null, verifiedClean: false,
    error: "Only JPEG and PNG files are supported. WebP and other formats carry C2PA differently and are out of scope here.",
  };
}

export function detectC2pa(data: Uint8Array): C2paReport {
  return processC2pa(data);
}
