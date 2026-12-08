import { App, TFile } from "obsidian";
import { buildAreaModel, StepInput } from "../core/panel-model";
import type { StepRegistry } from "../core/step-registry";
import { areaOf, FM, readStatus, readStepId, stepArea } from "../core/step";
import { parseIso } from "../core/time";
import type { TimeLogStore } from "../core/time-log";
import type { TimerState } from "../core/timer";
import type { StudyRoadmapSettings } from "../settings";
import type { PanelState } from "../ui/types";
import type { RoadmapSync } from "./roadmap-sync";
import type { StepFiles } from "./steps";

interface Sources {
	app: App;
	settings: StudyRoadmapSettings;
	sync: RoadmapSync | null;
	steps: StepFiles;
	store: TimeLogStore | null;
	registry: StepRegistry | null;
	timer: TimerState;
	canvas: TFile | null;
}

/** Gathers everything the panel shows. */
export async function buildPanelState(src: Sources): Promise<PanelState> {
	const { app, settings, sync, steps, store, registry, timer, canvas } = src;
	const root = settings.rootFolder.replace(/\/+$/, "");

	let area: PanelState["area"] = null;
	if (canvas && sync) {
		const areaPath = areaOf(canvas.path, root);
		if (areaPath) {
			const inputs: StepInput[] = (await sync.stepsOnCanvas(canvas)).map((file) => {
				const fm = app.metadataCache.getFileCache(file)?.frontmatter;
				return {
					id: readStepId(fm)!,
					title: file.basename,
					path: file.path,
					status: readStatus(fm),
					estimate: fm?.[FM.estimate],
					area: stepArea(file.path, canvas.path, root),
				};
			});
			const removed = registry ? registry.removedIn(areaPath, steps.all().keys()) : [];
			area = buildAreaModel({ path: areaPath, canvasPath: canvas.path }, inputs, store?.all() ?? [], removed);
		}
	}

	return {
		timer: timer && {
			stepId: timer.stepId,
			title: registry?.get(timer.stepId)?.title ?? steps.findById(timer.stepId)?.basename ?? "Unknown step",
			running: timer.startedAt !== null,
			startedAtMs: timer.startedAt !== null ? parseIso(timer.startedAt) : null,
		},
		area,
		timeFormat: settings.timeFormat,
		statusColors: settings.statusColors,
		trackingAvailable: store !== null,
	};
}

/**
 * The canvas the panel should show for the file the user is looking at:
 * an area canvas itself, or for a step note, the first canvas of its area.
 */
export function canvasForFile(app: App, file: TFile | null, root: string, sync: RoadmapSync): TFile | null {
	if (!file) return null;
	if (file.extension === "canvas") return sync.isAreaCanvas(file) ? file : null;
	if (file.extension !== "md" || !readStepId(app.metadataCache.getFileCache(file)?.frontmatter)) return null;
	const area = areaOf(file.path, root.replace(/\/+$/, ""));
	if (!area) return null;
	return sync.areaCanvases().find((c) => areaOf(c.path, root.replace(/\/+$/, "")) === area) ?? null;
}
