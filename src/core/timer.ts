import type { NewSession } from "./session";
import { parseIso, toLocalIso } from "./time";

/**
 * Timer state, persisted as-is so a running timer survives restarts.
 * - null: idle
 * - startedAt set: running on stepId since startedAt
 * - startedAt null: paused on stepId (nothing is counting)
 */
export type TimerState = { stepId: string; startedAt: string | null } | null;

export interface Transition {
	state: TimerState;
	/** A session closed by this transition, ready to be stored. */
	closed?: NewSession;
}

export function isRunning(state: TimerState): state is { stepId: string; startedAt: string } {
	return state !== null && state.startedAt !== null;
}

/** Seconds counted by the current run (0 when idle or paused). */
export function elapsedSeconds(state: TimerState, now: Date): number {
	if (!isRunning(state)) return 0;
	return Math.max(0, Math.floor((now.getTime() - parseIso(state.startedAt)) / 1000));
}

/**
 * Closes the running block, ending at `end`. Blocks that round to zero seconds
 * are dropped instead of stored.
 */
function close(state: { stepId: string; startedAt: string }, end: Date, note?: string): NewSession | undefined {
	if (end.getTime() < parseIso(state.startedAt)) throw new Error("Timer end is before its start");
	if (Math.floor((end.getTime() - parseIso(state.startedAt)) / 1000) < 1) return undefined;
	const session: NewSession = { stepId: state.stepId, start: state.startedAt, end: toLocalIso(end), source: "timer" };
	if (note && note.trim() !== "") session.note = note.trim();
	return session;
}

/** Starts timing `stepId`. A timer running on another step is closed first; the same step is a no-op. */
export function start(state: TimerState, stepId: string, now: Date): Transition {
	if (isRunning(state) && state.stepId === stepId) return { state };
	const closed = isRunning(state) ? close(state, now) : undefined;
	return { state: { stepId, startedAt: toLocalIso(now) }, closed };
}

/** Closes the running block but keeps the step selected. */
export function pause(state: TimerState, now: Date): Transition {
	if (!isRunning(state)) return { state };
	return { state: { stepId: state.stepId, startedAt: null }, closed: close(state, now) };
}

/** Starts a new block on the paused step. */
export function resume(state: TimerState, now: Date): Transition {
	if (state === null || isRunning(state)) return { state };
	return { state: { stepId: state.stepId, startedAt: toLocalIso(now) } };
}

/** Closes the running block (if any), with an optional note, and clears the timer. */
export function stop(state: TimerState, now: Date, note?: string): Transition {
	if (!isRunning(state)) return { state: null };
	return { state: null, closed: close(state, now, note) };
}
