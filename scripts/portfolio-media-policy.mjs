// Permitted-metadata policy for public portfolio media. Every format uses an
// allowlist: anything not listed (EXIF, XMP, ICC profiles, text chunks,
// timestamps, location boxes, audio tracks, caption comments) is rejected, so
// capture-device or personal metadata cannot reach the public tree.
const fail = msg => { throw new Error(msg); };

// Rendering-only PNG chunks. ICC profiles are excluded because their
// descriptions can name the capture display or device.
export const PNG_CHUNKS = Object.freeze(['IHDR', 'PLTE', 'tRNS', 'pHYs', 'sRGB', 'gAMA', 'cHRM', 'IDAT', 'IEND']);
export const WEBP_CHUNKS = Object.freeze(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF']);
// MP4 box paths that carry only stream structure. moov/udta/meta/ilst must be empty.
export const MP4_BOXES = Object.freeze([
  'ftyp', 'free', 'mdat', 'moov', 'moov/mvhd', 'moov/trak', 'moov/trak/tkhd', 'moov/trak/edts', 'moov/trak/edts/elst',
  'moov/trak/mdia', 'moov/trak/mdia/mdhd', 'moov/trak/mdia/hdlr', 'moov/trak/mdia/minf', 'moov/trak/mdia/minf/vmhd',
  'moov/trak/mdia/minf/dinf', 'moov/trak/mdia/minf/dinf/dref', 'moov/trak/mdia/minf/stbl',
  ...['stsd', 'stts', 'ctts', 'stss', 'stsc', 'stsz', 'stco', 'co64', 'sdtp', 'sgpd', 'sbgp'].map(b => 'moov/trak/mdia/minf/stbl/' + b),
  'moov/udta', 'moov/udta/meta', 'moov/udta/meta/hdlr', 'moov/udta/meta/ilst'
]);
const MP4_CONTAINERS = new Set(['moov', 'trak', 'edts', 'mdia', 'minf', 'dinf', 'stbl', 'udta', 'meta']);

function png(b, where) {
  if (b.length < 8 || !b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) fail(`Invalid PNG signature: ${where}`);
  let i = 8, first = true, ended = false;
  while (i < b.length) {
    if (ended || i + 12 > b.length) fail(`Malformed PNG: ${where}`);
    const n = b.readUInt32BE(i), type = b.toString('latin1', i + 4, i + 8);
    if (i + 12 + n > b.length) fail(`Malformed PNG: ${where}`);
    if (first !== (type === 'IHDR')) fail(`Malformed PNG: ${where}`);
    if (!PNG_CHUNKS.includes(type)) fail(`Prohibited PNG metadata ${JSON.stringify(type)}: ${where}`);
    first = false; ended = type === 'IEND'; i += 12 + n;
  }
  if (!ended) fail(`Malformed PNG: ${where}`);
}

function webp(b, where) {
  if (b.length < 12 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP' || b.readUInt32LE(4) + 8 !== b.length) fail(`Invalid WebP: ${where}`);
  for (let i = 12; i < b.length;) {
    if (i + 8 > b.length) fail(`Malformed WebP: ${where}`);
    const type = b.toString('latin1', i, i + 4), n = b.readUInt32LE(i + 4);
    if (i + 8 + n > b.length) fail(`Malformed WebP: ${where}`);
    if (!WEBP_CHUNKS.includes(type)) fail(`Prohibited WebP metadata ${JSON.stringify(type)}: ${where}`);
    // VP8X flags: ICC (0x20), EXIF (0x08) and XMP (0x04) must be absent.
    if (type === 'VP8X' && (n < 1 || (b[i + 8] & 0x2c))) fail(`Prohibited WebP metadata flags: ${where}`);
    i += 8 + n + (n & 1);
  }
}

function mp4(b, where) {
  if (b.toString('ascii', 4, 8) !== 'ftyp') fail(`Invalid MP4 signature: ${where}`);
  let videoTracks = 0;
  const walk = (start, end, parent) => {
    for (let s = start; s < end;) {
      if (s + 8 > end) fail(`Malformed MP4: ${where}`);
      let n = b.readUInt32BE(s), h = 8;
      const type = b.toString('latin1', s + 4, s + 8), path = parent ? parent + '/' + type : type;
      if (n === 1) { if (s + 16 > end) fail(`Malformed MP4: ${where}`); n = Number(b.readBigUInt64BE(s + 8)); h = 16; }
      else if (n === 0) n = end - s;
      if (n < h || s + n > end) fail(`Malformed MP4: ${where}`);
      if (!MP4_BOXES.includes(path)) fail(`Prohibited MP4 metadata ${JSON.stringify(path)}: ${where}`);
      if (['mvhd', 'tkhd', 'mdhd'].includes(type)) {
        const offset = s + h;
        const version = b[offset];
        const width = version === 0 ? 4 : version === 1 ? 8 : 0;
        if (!width || n < h + 4 + 2 * width) fail(`Malformed MP4 timestamp fields: ${where}`);
        if (b.subarray(offset + 4, offset + 4 + 2 * width).some(byte => byte !== 0)) fail(`Prohibited MP4 timestamp in ${path}: ${where}`);
      }
      if (path === 'moov/udta/meta/ilst' && n !== h) fail(`Prohibited MP4 metadata items: ${where}`);
      if (path === 'moov/trak/mdia/hdlr') {
        const handler = b.toString('latin1', s + h + 8, s + h + 12);
        if (handler !== 'vide') fail(`Prohibited MP4 ${JSON.stringify(handler)} track: ${where}`);
        videoTracks++;
      }
      if (MP4_CONTAINERS.has(type)) walk(s + h + (type === 'meta' ? 4 : 0), s + n, path);
      s += n;
    }
  };
  walk(0, b.length, '');
  if (videoTracks !== 1) fail(`MP4 must contain exactly one video track: ${where}`);
}

// Public captions and transcripts: plain UTF-8 text only, with no comments,
// links, contact details or local filesystem paths.
const PRIVATE_TEXT = [
  [/(?:^|[\s"'(])(?:\/Users\/|\/Volumes\/|\/private\/|\/var\/folders\/|~\/|[A-Za-z]:\\)/, 'local filesystem path'],
  [/\b(?:file|https?|ftp):\/\//i, 'link'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, 'email address'],
  [/\b[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}\b/i, 'device or record identifier']
];
function text(b, where, kind) {
  let s;
  try { s = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { fail(`Invalid UTF-8 ${kind}: ${where}`); }
  if (s.charCodeAt(0) === 0xfeff || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(s)) fail(`Prohibited control characters in ${kind}: ${where}`);
  for (const [re, label] of PRIVATE_TEXT) if (re.test(s)) fail(`Prohibited ${label} in ${kind}: ${where}`);
  if (kind === 'captions') {
    if (!/^WEBVTT(?:\r?\n|$)/.test(s) || !s.includes('-->')) fail(`Invalid captions: ${where}`);
    if (/(?:^|\n)(?:NOTE|STYLE|REGION)\b/.test(s)) fail(`Prohibited caption comment or style block: ${where}`);
  } else if (!s.trim()) fail(`Empty transcript: ${where}`);
}

export function checkMediaMetadata(bytes, ext, where) {
  if (ext === 'png') return png(bytes, where);
  if (ext === 'webp') return webp(bytes, where);
  if (ext === 'mp4') return mp4(bytes, where);
  if (ext === 'vtt') return text(bytes, where, 'captions');
  if (ext === 'txt') return text(bytes, where, 'transcript');
  fail(`Unsupported media format: ${where}`);
}
