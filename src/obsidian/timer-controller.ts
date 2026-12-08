import { App, Notice, TFile } from "obsidian";
import { createSession, NewSession, Session } from "../core/session";
import type { StepRegistry } from "../core/step-registry";
import { formatElapsed, parseIso } from "../core/time";
import { elapsedSeconds, isRunning, pause, resume, start, stop, TimerState, Transition } from "../core/timer";
import type { TimeLogStore } from "../core/time-log";
import { isLongRunning } from "../core/session";
import type { StudyRoadmapSettings } from "../settings";
import { LongSessionModal, StopTimerModal } from "./modals";
import type { StepFiles } from "./steps";

/**
 * Runs the single study timer: applies transitions, stores closed sessions,
 * persists the state, keeps `time-spent` current and drives the status bar.
 */
export class TimerController {
	/** startedAt of the run we already warned about, so each run warns once. */
	private warnedFor: string | null = null;

	constructor(
		private readonly app: App,
		private state: TimerState,
		private readonly store: TimeLogStore,
		private readonly steps: StepFiles,
		private readonly registry: StepRegistry | null,
		private readonly settings: () => StudyRoadmapSettings,
		private readonly persist: (state: TimerState) => Promise<void>,
		private readonly statusBarEl: HTMLElement,
	) {
		this.render();
	}

	private listeners = new Set<() => void>();

	get current(): TimerState {
		return this.state;
	}

	/** Subscribes to timer and session changes. Returns an unsubscribe function. */
	onChange(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	/** Stores a manually logged session. Returns false (after a notice) if it could not be saved. */
	async addSession(input: NewSession): Promise<boolean> {
		try {
			await this.store.add(createSession(input));
			await this.steps.refreshTimeSpent(input.stepId, this.store.all());
		} catch (e) {
			console.error("[study-roadmap] could not add session:", e);
			new Notice(`Study Roadmap: could not save the session (${(e as Error).message}).`);
			return false;
		}
		this.notify();
		return true;
	}

	/** Replaces a stored session (edited in the history modal). */
	async updateSession(session: Session): Promise<boolean> {
		return this.changeStored(session.stepId, () => this.store.update(session));
	}

	async removeSession(session: Session): Promise<boolean> {
		return this.changeStored(session.stepId, () => this.store.remove(session.id));
	}

	sessionsFor(stepId: string): Session[] {
		return this.store.forStep(stepId);
	}

	allSessions(): Session[] {
		return this.store.all();
	}

	private async changeStored(stepId: string, change: () => Promise<void>): Promise<boolean> {
		try {
			await change();
			await this.steps.refreshTimeSpent(stepId, this.store.all());
		} catch (e) {
			console.error("[study-roadmap] could not change session:", e);
			new Notice(`Study Roadmap: could not save the change (${(e as Error).message}).`);
			return false;
		}
		this.notify();
		return true;
	}

	private notify(): void {
		for (const listener of this.listeners) listener();
	}

	async startOn(file: TFile): Promise<void> {
		const stepId = this.steps.idOf(file);
		if (!stepId) {
			new Notice("This note is not a roadmap step. Place it on an area canvas first.");
			return;
		}
		if (await this.apply(start(this.state, stepId, new Date()))) {
			if (this.steps.statusOf(file) === "todo") await this.steps.setStatus(file, "doing");
		}
	}

	async togglePause(): Promise<void> {
		if (this.state === null) return;
		await this.apply(isRunning(this.state) ? pause(this.state, new Date()) : resume(this.state, new Date()));
	}

	/** Asks for a note when a block is running; clears straight away when paused. */
	requestStop(): void {
		if (this.state === null) return;
		if (!isRunning(this.state)) {
			void this.apply(stop(this.state, new Date()));
			return;
		}
		new StopTimerModal(this.app, this.titleOf(this.state.stepId), (note) => {
			void this.apply(stop(this.state, new Date(), note));
		}).open();
	}

	/** Called every second: refreshes the status bar and checks for forgotten timers. */
	tick(): void {
		this.render();
		this.checkLongSession();
	}

	/** Stores the closed session, then persists the new state. Returns false if nothing changed. */
	private async apply(t: Transition): Promise<boolean> {
		if (t.state === this.state && !t.closed) return false;
		try {
			if (t.closed) {
				await this.store.add(createSession(t.closed));
				await this.steps.refreshTimeSpent(t.closed.stepId, this.store.all());
			}
			this.state = t.state;
			await this.persist(this.state);
		} catch (e) {
			console.error("[study-roadmap] timer update failed:", e);
			new Notice(`Study Roadmap: could not save the session (${(e as Error).message}).`);
			return false;
		}
		this.render();
		this.notify();
		return true;
	}

	private checkLongSession(): void {
		const state = this.state;
		if (!isRunning(state) || this.warnedFor === state.startedAt) return;
		const threshold = this.settings().longSessionHours * 3600;
		if (threshold <= 0 || !isLongRunning(state.startedAt, new Date(), threshold)) return;

		this.warnedFor = state.startedAt;
		new LongSessionModal(this.app, this.titleOf(state.stepId), new Date(parseIso(state.startedAt)), (choice) => {
			// The user may have stopped or switched the timer while the modal was open.
			if (choice.action === "stop" && this.state === state) void this.apply(stop(state, choice.end));
		}).open();
	}

	private render(): void {
		const state = this.state;
		if (state === null) {
			this.statusBarEl.setText("");
			this.statusBarEl.hide();
			return;
		}
		this.statusBarEl.show();
		const title = this.titleOf(state.stepId);
		if (isRunning(state)) {
			this.statusBarEl.setText(`⏱ ${formatElapsed(elapsedSeconds(state, new Date()))} · ${title}`);
			this.statusBarEl.setAttr("aria-label", "Click to pause");
		} else {
			this.statusBarEl.setText(`⏸ ${title}`);
			this.statusBarEl.setAttr("aria-label", "Click to resume");
		}
	}

	private titleOf(stepId: string): string {
		return this.registry?.get(stepId)?.title ?? this.steps.findById(stepId)?.basename ?? "Unknown step";
	}
}
