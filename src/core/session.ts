import { monthKey, parseIso, secondsBetween } from "./time";

export type SessionSource = "timer" | "manual";

/** One contiguous block of study time on a step. Stored in the monthly log files. */
export interface Session {
	id: string;
	/** The step's `roadmap-id` (UUID in its frontmatter). */
	stepId: string;
	/** ISO 8601 with local offset. */
	start: string;
	/** ISO 8601 with local offset. Always >= start. */
	end: string;
	source: SessionSource;
	note?: string;
}

export interface NewSession {
	stepId: string;
	start: string;
	end: string;
	source: SessionSource;
	note?: string;
}

export function newId(): string {
	return crypto.randomUUID();
}

/** Builds a validated session with a fresh id. */
export function createSession(input: NewSession, id: string = newId()): Session {
	const session: Session = { id, ...input };
	if (session.note !== undefined && session.note.trim() === "") delete session.note;
	assertValidSession(session);
	return session;
}

export function sessionSeconds(session: Pick<Session, "start" | "end">): number {
	return secondsBetween(session.start, session.end);
}

export function sessionMonth(session: Pick<Session, "start">): string {
	return monthKey(session.start);
}

/** Throws a descriptive error if the value is not a well-formed session. */
export function assertValidSession(value: unknown): asserts value is Session {
	if (typeof value !== "object" || value === null) throw new Error("Session must be an object");
	const s = value as Record<string, unknown>;
	for (const key of ["id", "stepId", "start", "end"] as const) {
		if (typeof s[key] !== "string" || s[key] === "") throw new Error(`Session.${key} must be a non-empty string`);
	}
	if (s.source !== "timer" && s.source !== "manual") throw new Error(`Session.source must be "timer" or "manual"`);
	if (s.note !== undefined && typeof s.note !== "string") throw new Error("Session.note must be a string");
	parseIso(s.start as string);
	parseIso(s.end as string);
	secondsBetween(s.start as string, s.end as string);
}

/** True when an open timer started at `startIso` has run past `thresholdSeconds` at `now`. */
export function isLongRunning(startIso: string, now: Date, thresholdSeconds: number): boolean {
	return (now.getTime() - parseIso(startIso)) / 1000 > thresholdSeconds;
}
