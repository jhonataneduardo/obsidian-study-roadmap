/**
 * Time helpers: local ISO timestamps with offset, durations, formatting and parsing.
 * Pure functions, no Obsidian dependency.
 */

export type TimeFormat = "hm" | "clock";

const pad = (n: number, width = 2) => String(Math.trunc(Math.abs(n))).padStart(width, "0");

/**
 * Formats a date as ISO 8601 with the local UTC offset, e.g. "2026-12-08T10:00:00-03:00".
 * `offsetMinutes` follows the ECMAScript convention of Date#getTimezoneOffset
 * (UTC minus local, so UTC-3 is +180); it defaults to the system offset for `date`.
 */
export function toLocalIso(date: Date, offsetMinutes = date.getTimezoneOffset()): string {
	const local = new Date(date.getTime() - offsetMinutes * 60_000);
	const sign = offsetMinutes <= 0 ? "+" : "-";
	const abs = Math.abs(offsetMinutes);
	return (
		`${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}` +
		`T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}` +
		`${sign}${pad(abs / 60)}:${pad(abs % 60)}`
	);
}

/** Parses an ISO timestamp into epoch milliseconds; throws on invalid input. */
export function parseIso(iso: string): number {
	const ms = Date.parse(iso);
	if (Number.isNaN(ms)) throw new Error(`Invalid timestamp: "${iso}"`);
	return ms;
}

/** Whole seconds between two ISO timestamps. Throws if end is before start. */
export function secondsBetween(startIso: string, endIso: string): number {
	const diff = parseIso(endIso) - parseIso(startIso);
	if (diff < 0) throw new Error(`End (${endIso}) is before start (${startIso})`);
	return Math.floor(diff / 1000);
}

/**
 * "YYYY-MM" of the moment, in the timestamp's own local offset.
 * A session belongs to the month it started in, as the user saw it on the clock.
 */
export function monthKey(iso: string): string {
	parseIso(iso);
	const match = /^(\d{4})-(\d{2})-/.exec(iso);
	if (!match) throw new Error(`Timestamp is not in YYYY-MM-DD... form: "${iso}"`);
	return `${match[1]}-${match[2]}`;
}

/** Formats seconds as "1h 30m" (hm) or "1:30" (clock). Seconds are truncated. */
export function formatDuration(totalSeconds: number, format: TimeFormat = "hm"): string {
	const seconds = Math.max(0, Math.floor(totalSeconds));
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	if (format === "clock") return `${hours}:${pad(minutes)}`;
	if (hours === 0) return `${minutes}m`;
	if (minutes === 0) return `${hours}h`;
	return `${hours}h ${minutes}m`;
}

/**
 * Formats a running timer with seconds, "1:05:09" or "5:09" under an hour.
 */
export function formatElapsed(totalSeconds: number): string {
	const seconds = Math.max(0, Math.floor(totalSeconds));
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	const s = seconds % 60;
	return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/**
 * Parses a human duration into seconds. Accepts "10h", "90m", "1h30m", "1h 30m",
 * "1.5h", "1:30" (h:mm) and a bare number (hours). Returns null if unparseable.
 */
export function parseDuration(input: string | number | null | undefined): number | null {
	if (input === null || input === undefined) return null;
	if (typeof input === "number") return Number.isFinite(input) && input >= 0 ? Math.round(input * 3600) : null;

	const text = input.trim().toLowerCase();
	if (text === "") return null;

	const clock = /^(\d+):([0-5]\d)$/.exec(text);
	if (clock) return Number(clock[1]) * 3600 + Number(clock[2]) * 60;

	if (/^\d+(\.\d+)?$/.test(text)) return Math.round(Number(text) * 3600);

	const units = /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?$/.exec(text);
	if (units && (units[1] !== undefined || units[2] !== undefined)) {
		const h = units[1] ? Number(units[1]) : 0;
		const m = units[2] ? Number(units[2]) : 0;
		return Math.round(h * 3600 + m * 60);
	}
	return null;
}
