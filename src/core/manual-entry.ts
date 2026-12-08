import type { NewSession } from "./session";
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

