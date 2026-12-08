import type { NewSession, Session } from "./session";
import { parseDuration, toLocalIso } from "./time";

/** Validates the manual entry form. Returns the session or an error message. */
export function buildManualSession(
	stepId: string,
	date: string,
	time: string,
	duration: string,
	note: string,
	now: Date,
): NewSession | string {
	if (!stepId) return "Choose a step.";
	const seconds = parseDuration(duration);
	if (seconds === null || seconds <= 0) return "Enter a duration like 45m or 1h30m.";
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Enter a valid date.";

	let start: Date;
	if (time) {
		start = new Date(`${date}T${time}`);
	} else {
		if (date !== toLocalIso(now).slice(0, 10)) return "Enter a start time for days other than today.";
		start = new Date(now.getTime() - seconds * 1000);
	}
	if (Number.isNaN(start.getTime())) return "Enter a valid start time.";
	const end = new Date(start.getTime() + seconds * 1000);
	if (end.getTime() > now.getTime() + 60_000) return `That would end in the future (${end.toLocaleString()}).`;

	const session: NewSession = { stepId, start: toLocalIso(start), end: toLocalIso(end), source: "manual" };
	if (note.trim()) session.note = note.trim();
	return session;
}


/** "YYYY-MM-DDTHH:MM:SS" in local time, the value of <input type="datetime-local" step="1">. */
export function toDatetimeLocalValue(iso: string): string {
	return toLocalIso(new Date(iso)).slice(0, 19);
}

/**
 * Validates an edit of a stored session. Inputs are datetime-local values
 * ("YYYY-MM-DDTHH:MM" or with ":SS"), read as local time. Returns the updated
 * session (same id, step and source) or an error message.
 */
export function buildEditedSession(
	original: Session,
	startValue: string,
	endValue: string,
	note: string,
	now: Date,
): Session | string {
	const start = new Date(startValue);
	const end = new Date(endValue);
	if (!startValue || Number.isNaN(start.getTime())) return "Enter a valid start.";
	if (!endValue || Number.isNaN(end.getTime())) return "Enter a valid end.";
	if (end.getTime() <= start.getTime()) return "The end must be after the start.";
	if (end.getTime() > now.getTime() + 60_000) return "The end cannot be in the future.";

	// Keep the stored timestamps (and their offsets) for fields the user did not change.
	const startIso = startValue === toDatetimeLocalValue(original.start) ? original.start : toLocalIso(start);
	const endIso = endValue === toDatetimeLocalValue(original.end) ? original.end : toLocalIso(end);

	const session: Session = { id: original.id, stepId: original.stepId, start: startIso, end: endIso, source: original.source };
	if (note.trim()) session.note = note.trim();
	return session;
}
