import type { Session } from "./session";
import type { Status } from "./step";
import { parseDuration } from "./time";
import { areaTotals, progress, totalsByStep } from "./totals";

/** A step note as the panel needs it, gathered by the plugin. */
export interface StepInput {
	id: string;
	title: string;
	path: string;
	status: Status;
	/** Raw `estimate` frontmatter value. */
	estimate: unknown;
	/** Area the step counts toward (may differ from the panel's area). */
	area: string | null;
}

export interface StepRow {
	id: string;
	title: string;
	path: string;
	status: Status;
	seconds: number;
	estimateSeconds: number | null;
	/** False for notes from another area shown on this canvas: listed, not counted. */
	counted: boolean;
}

export interface AreaModel {
	name: string;
	path: string;
	canvasPath: string;
	steps: StepRow[];
	removedSeconds: number;
	totalSeconds: number;
	/** 0..1, over counted steps. */
	progress: number;
	doneCount: number;
	countedSteps: number;
}

/**
 * Builds the area section of the panel.
 * @param steps step notes on the canvas, in canvas order
 * @param removedIds ids registered to this area whose notes are gone
 */
export function buildAreaModel(
	area: { path: string; canvasPath: string },
	steps: readonly StepInput[],
	sessions: readonly Session[],
	removedIds: readonly string[],
): AreaModel {
	const counted = steps.filter((s) => s.area === area.path);
	const totals = areaTotals(sessions, counted.map((s) => s.id), removedIds);
	const all = totalsByStep(sessions);

	const rows: StepRow[] = steps.map((s) => ({
		id: s.id,
		title: s.title,
		path: s.path,
		status: s.status,
		seconds: all.get(s.id) ?? 0,
		estimateSeconds: parseDuration(typeof s.estimate === "number" || typeof s.estimate === "string" ? s.estimate : null),
		counted: s.area === area.path,
	}));

	const statuses = counted.map((s) => s.status);
	return {
		name: area.path.slice(area.path.lastIndexOf("/") + 1),
		path: area.path,
		canvasPath: area.canvasPath,
		steps: rows,
		removedSeconds: totals.removed,
		totalSeconds: totals.total,
		progress: progress(statuses),
		doneCount: statuses.filter((s) => s === "done").length,
		countedSteps: statuses.length,
	};
}
