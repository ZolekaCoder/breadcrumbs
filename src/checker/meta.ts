import exifr from 'exifr';
import type { PhotoMeta } from './types';

// Read capture time and GPS from the file itself, in the browser. Nothing here
// is uploaded: the copy sent for analysis is re-drawn and carries no metadata.
export async function readMeta(file: File): Promise<PhotoMeta> {
  const addedAt = Date.now();
  try {
    const tags = await exifr.parse(file, {
      reviveValues: false,
      pick: ['DateTimeOriginal', 'CreateDate', 'OffsetTimeOriginal', 'OffsetTime'],
    });
    const gps = await exifr.gps(file).catch(() => undefined);
    const rawOriginal = typeof tags?.DateTimeOriginal === 'string' ? tags.DateTimeOriginal : null;
    const rawCreate = typeof tags?.CreateDate === 'string' ? tags.CreateDate : null;
    const raw = rawOriginal ?? rawCreate;
    const offset = (tags?.OffsetTimeOriginal ?? tags?.OffsetTime ?? null) as string | null;
    const okGps = gps && Number.isFinite(gps.latitude) && Number.isFinite(gps.longitude) && !(gps.latitude === 0 && gps.longitude === 0);
    return {
      capture: raw ? { raw, field: rawOriginal ? 'DateTimeOriginal' : 'CreateDate', offset } : null,
      gps: okGps ? { lat: gps.latitude, lon: gps.longitude } : null,
      addedAt,
    };
  } catch {
    // PNGs, screenshots and many app exports simply have nothing to read.
    return { capture: null, gps: null, addedAt };
  }
}

const RAW = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/;
const OFFSET = /^([+-])(\d{2}):?(\d{2})$/;

/** The camera's clock reading, as numbers. */
export function clockParts(raw: string) {
  const m = RAW.exec(raw.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  return { y: +y, mo: +mo, d: +d, h: +h, mi: +mi, s: +(s ?? 0) };
}

/** An exact moment, only possible when the camera recorded its time zone. */
export function captureInstant(raw: string, offset: string | null) {
  const p = clockParts(raw);
  const o = offset ? OFFSET.exec(offset.trim()) : null;
  if (!p || !o) return null;
  const sign = o[1] === '-' ? -1 : 1;
  const mins = sign * (+o[2] * 60 + +o[3]);
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - mins * 60_000;
}

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n: number) => String(n).padStart(2, '0');

/** "Monday 7 December 2026, 17:14" in the camera's own clock time. */
export function formatClock(raw: string) {
  const p = clockParts(raw);
  if (!p) return raw;
  const day = days[new Date(Date.UTC(p.y, p.mo - 1, p.d)).getUTCDay()];
  return `${day} ${p.d} ${months[p.mo - 1]} ${p.y}, ${pad(p.h)}:${pad(p.mi)}`;
}

export function formatLocal(ms: number) {
  const d = new Date(ms);
  return `${days[d.getDay()]} ${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** How long before `ref` a moment was: "38 minutes", "about 2 hours". */
export function gap(ms: number, ref = Date.now()) {
  const mins = Math.round((ref - ms) / 60_000);
  if (mins < 0) return null;
  if (mins < 1) return 'moments';
  if (mins < 60) return `${mins} ${mins === 1 ? 'minute' : 'minutes'}`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `about ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  return `${Math.round(hours / 24)} days`;
}

/** The camera clock read as if it were in the visitor's own time zone. */
export function clockAsLocal(raw: string) {
  const p = clockParts(raw);
  return p ? new Date(p.y, p.mo - 1, p.d, p.h, p.mi, p.s).getTime() : null;
}

/** The current time-zone offset as "+01:00". */
export function localOffset(at = Date.now()) {
  const m = -new Date(at).getTimezoneOffset();
  const sign = m < 0 ? '-' : '+';
  const a = Math.abs(m);
  return `${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

/** Format a moment as an EXIF clock string in the visitor's time zone. */
export function toRaw(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}:${pad(d.getMonth() + 1)}:${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
