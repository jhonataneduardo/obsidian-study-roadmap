import type { Status } from "./core/step";
import type { TimeFormat } from "./core/time";

/** Canvas color: "" (default/none) or "1".."6" (red, orange, yellow, green, cyan, purple). */
export type CanvasColor = "" | "1" | "2" | "3" | "4" | "5" | "6";

export interface StudyRoadmapSettings {
	rootFolder: string;
	statusColors: Record<Status, CanvasColor>;
	longSessionHours: number;
	timeFormat: TimeFormat;
}

export const DEFAULT_SETTINGS: StudyRoadmapSettings = {
	rootFolder: "Roadmaps",
	statusColors: { todo: "", doing: "5", done: "4", review: "2" },
	longSessionHours: 3,
	timeFormat: "hm",
};

export function timeLogDir(settings: StudyRoadmapSettings): string {
	return `${settings.rootFolder.replace(/\/+$/, "")}/.time-log`;
}
