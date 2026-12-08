import type { AreaModel } from "../core/panel-model";
import type { Status } from "../core/step";
import type { TimeFormat } from "../core/time";

export interface TimerView {
	stepId: string;
	title: string;
	running: boolean;
	/** Epoch ms of the current block; null when paused. */
	startedAtMs: number | null;
}

export interface PanelState {
	timer: TimerView | null;
	area: AreaModel | null;
	timeFormat: TimeFormat;
	/** Canvas color per status ("" or "1".."6"), from the settings. */
	statusColors: Record<Status, string>;
	/** False when the time log could not be loaded (timer disabled). */
	trackingAvailable: boolean;
}

export interface PanelActions {
	start(path: string): void;
	togglePause(): void;
	stop(): void;
	open(path: string): void;
	setStatus(path: string, status: Status): void;
	logTime(stepId: string | null): void;
	showHistory(stepId: string, title: string): void;
	newArea(): void;
	newStep(): void;
}
