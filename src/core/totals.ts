import { Session, sessionSeconds } from "./session";

/** Seconds per stepId. */
export function totalsByStep(sessions: readonly Session[]): Map<string, number> {
	const totals = new Map<string, number>();
	for (const s of sessions) totals.set(s.stepId, (totals.get(s.stepId) ?? 0) + sessionSeconds(s));
	return totals;
}

export function totalForStep(sessions: readonly Session[], stepId: string): number {
	let total = 0;
	for (const s of sessions) if (s.stepId === stepId) total += sessionSeconds(s);
	return total;
}

export interface AreaTotals {
	/** Seconds per existing step of the area (steps with no time are present with 0). */
	perStep: Map<string, number>;
	/** Seconds attributed to steps whose notes no longer exist. */
	removed: number;
	total: number;
}

/**
 * Totals for an area.
 * @param areaStepIds ids of steps whose notes currently live in the area's folder
 * @param removedStepIds ids known to have belonged to the area but whose notes are gone
 */
export function areaTotals(
	sessions: readonly Session[],
	areaStepIds: Iterable<string>,
	removedStepIds: Iterable<string> = [],
): AreaTotals {
	const perStep = new Map<string, number>();
	for (const id of areaStepIds) perStep.set(id, 0);
	const removedIds = new Set(removedStepIds);
	let removed = 0;

	for (const s of sessions) {
		const secs = sessionSeconds(s);
		if (perStep.has(s.stepId)) perStep.set(s.stepId, perStep.get(s.stepId)! + secs);
		else if (removedIds.has(s.stepId)) removed += secs;
	}

	let total = removed;
	for (const secs of perStep.values()) total += secs;
	return { perStep, removed, total };
}

/** Fraction (0..1) of steps that are done. Empty area → 0. */
export function progress(statuses: readonly string[]): number {
	if (statuses.length === 0) return 0;
	return statuses.filter((s) => s === "done").length / statuses.length;
}
