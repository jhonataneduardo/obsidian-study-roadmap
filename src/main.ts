import { Component, debounce, Notice, Plugin, TFile } from "obsidian";
import { writable } from "svelte/store";
import { findOverlaps, type Session } from "./core/session";
import { validateName, type Status } from "./core/step";
import { StepRegistry } from "./core/step-registry";
import { TimeLogStore } from "./core/time-log";
import type { TimerState } from "./core/timer";
import { RoadmapSync } from "./obsidian/roadmap-sync";
import { StepFiles } from "./obsidian/steps";
import { createArea, createStep } from "./obsidian/creation";
import {
	confirmOverlap,
	ManualEntryModal,
	NamePromptModal,
	SessionHistoryModal,
	StepPickerModal,
} from "./obsidian/modals";
import { buildPanelState, canvasForFile } from "./obsidian/panel-data";
import { TimerController } from "./obsidian/timer-controller";
import { VaultLogFs } from "./obsidian/vault-fs";
import { DEFAULT_SETTINGS, StudyRoadmapSettings, timeLogDir } from "./settings";
import { StudyRoadmapSettingTab } from "./settings-tab";
import { PANEL_VIEW_TYPE, PanelView } from "./ui/panel-view";
import type { PanelActions, PanelState } from "./ui/types";

/** Shape of the plugin's data.json. */
interface PluginData {
	settings?: Partial<StudyRoadmapSettings>;
	timer?: TimerState;
}

export default class StudyRoadmapPlugin extends Plugin {
	settings: StudyRoadmapSettings = DEFAULT_SETTINGS;
	private timerState: TimerState = null;

	registry: StepRegistry | null = null;
	store: TimeLogStore | null = null;
	steps!: StepFiles;
	sync: RoadmapSync | null = null;
	timer: TimerController | null = null;

	/** What the sidebar panel shows; rebuilt (debounced) whenever something relevant changes. */
	readonly panelModel = writable<PanelState>({
		timer: null,
		area: null,
		timeFormat: DEFAULT_SETTINGS.timeFormat,
		statusColors: DEFAULT_SETTINGS.statusColors,
		trackingAvailable: true,
	});
	/** The area canvas the panel follows: the last one the user looked at. */
	private panelCanvas: TFile | null = null;
	readonly refreshPanel = debounce(() => void this.rebuildPanel(), 150, true);

	private statusBarEl!: HTMLElement;
	/** Everything tied to the roadmaps folder; rebuilt when the folder changes. */
	private runtime: Component | null = null;

	async onload() {
		await this.loadPluginData();
		this.steps = new StepFiles(this.app);
		this.statusBarEl = this.addStatusBarItem();
		this.statusBarEl.hide();
		this.statusBarEl.addClass("mod-clickable");
		this.registerDomEvent(this.statusBarEl, "click", () => void this.timer?.togglePause());

		this.registerView(PANEL_VIEW_TYPE, (leaf) => new PanelView(leaf, this.panelModel, this.panelActions()));
		this.addRibbonIcon("map", "Open study roadmap panel", () => void this.openPanel());
		this.addSettingTab(new StudyRoadmapSettingTab(this.app, this));
		this.registerCommands();

		this.app.workspace.onLayoutReady(() => void this.startRuntime());
	}

	/** Loads the folder's data and wires sync, timer and events into a fresh child component. */
	private async startRuntime() {
		const runtime = new Component();
		this.runtime = runtime;
		this.addChild(runtime);

		const fs = new VaultLogFs(this.app.vault.adapter);
		const dir = timeLogDir(this.settings);
		this.registry = await this.loadOrWarn(new StepRegistry(fs, dir), `${dir}/steps.json`, "Step tracking");
		this.store = await this.loadOrWarn(new TimeLogStore(fs, dir), dir, "Time tracking");

		this.sync = new RoadmapSync(this.app, () => this.settings, this.registry);
		this.registerEvents(runtime);

		if (this.store) {
			this.timer = new TimerController(
				this.app,
				this.timerState,
				this.store,
				this.steps,
				this.registry,
				() => this.settings,
				(state) => this.saveTimerState(state),
				this.statusBarEl,
			);
			runtime.registerInterval(window.setInterval(() => this.timer?.tick(), 1000));
			runtime.register(this.timer.onChange(() => this.refreshPanel()));
		} else {
			this.statusBarEl.hide();
		}
		this.followActiveFile();

		await this.sync.syncAll();
		if (this.store) await this.steps.refreshAllTimeSpent(this.store.all());
		this.refreshPanel();
	}

	/**
	 * Switches the roadmaps folder. Nothing is moved: the plugin just starts
	 * reading areas and the time log from the new place.
	 */
	async changeRootFolder(folder: string) {
		this.settings.rootFolder = folder;
		await this.savePluginData();
		if (this.runtime) this.removeChild(this.runtime);
		this.runtime = null;
		this.registry = this.store = this.sync = this.timer = null;
		this.panelCanvas = null;
		await this.startRuntime();
		new Notice(`Study Roadmap: now using "${folder}".`);
	}

	private registerCommands() {
		this.addCommand({
			id: "open-panel",
			name: "Open roadmap panel",
			callback: () => void this.openPanel(),
		});

		this.addCommand({
			id: "new-area",
			name: "New area…",
			callback: () => this.newArea(),
		});

		this.addCommand({
			id: "new-step",
			name: "New step in this area…",
			checkCallback: (checking) => {
				const canvas = this.targetCanvas();
				if (!canvas) return false;
				if (!checking) this.newStep(canvas);
				return true;
			},
		});

		this.addCommand({
			id: "log-time",
			name: "Log study time manually…",
			checkCallback: (checking) => {
				if (!this.timer) return false;
				if (!checking) this.openManualEntry(this.steps.idOf(this.app.workspace.getActiveFile()));
				return true;
			},
		});

		this.addCommand({
			id: "start-timer",
			name: "Start timer…",
			checkCallback: (checking) => {
				if (!this.timer) return false;
				if (!checking) void this.startTimerCommand();
				return true;
			},
		});

		this.addCommand({
			id: "toggle-pause-timer",
			name: "Pause / resume timer",
			checkCallback: (checking) => {
				if (!this.timer?.current) return false;
				if (!checking) void this.timer.togglePause();
				return true;
			},
		});

		this.addCommand({
			id: "stop-timer",
			name: "Stop timer",
			checkCallback: (checking) => {
				if (!this.timer?.current) return false;
				if (!checking) this.timer.requestStop();
				return true;
			},
		});

		this.addCommand({
			id: "show-history",
			name: "Show session history of current note",
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				const id = this.steps.idOf(file);
				if (!this.timer || !id || !file) return false;
				if (!checking) this.openHistory(id, file.basename);
				return true;
			},
		});

		this.addCommand({
			id: "resync-roadmaps",
			name: "Resync all roadmaps",
			callback: async () => {
				await this.sync?.syncAll();
				if (this.store) await this.steps.refreshAllTimeSpent(this.store.all());
				new Notice("Study Roadmap: roadmaps resynced.");
			},
		});
	}

	/**
	 * On a step note: start it. On an area canvas: pick among its steps.
	 * Anywhere else: pick among all steps.
	 */
	private async startTimerCommand() {
		const timer = this.timer!;
		const active = this.app.workspace.getActiveFile();
		if (active && this.steps.idOf(active)) return timer.startOn(active);

		const onCanvas = active && this.sync?.isAreaCanvas(active);
		const files = onCanvas ? await this.sync!.stepsOnCanvas(active) : [...this.steps.all().values()];
		if (files.length === 0) {
			new Notice(onCanvas ? "This canvas has no steps yet." : "No roadmap steps yet. Place notes on an area canvas.");
			return;
		}
		const choices = files.map((file) => {
			const id = this.steps.idOf(file)!;
			return { file, area: this.registry?.get(id)?.area ?? null };
		});
		new StepPickerModal(this.app, choices, (file) => void timer.startOn(file), "Start timer on…").open();
	}

	private registerEvents(runtime: Component) {
		const sync = this.sync!;
		const { vault, metadataCache } = this.app;

		runtime.registerEvent(
			vault.on("modify", (file) => {
				if (sync.isAreaCanvas(file)) sync.scheduleCanvas(file);
			}),
		);
		runtime.registerEvent(
			vault.on("create", (file) => {
				if (sync.isAreaCanvas(file)) sync.scheduleCanvas(file);
			}),
		);
		runtime.registerEvent(
			metadataCache.on("changed", (file) => {
				if (file instanceof TFile && file.extension === "md") void sync.onNoteChanged(file);
			}),
		);
		runtime.registerEvent(vault.on("rename", (file, oldPath) => void sync.onRename(file, oldPath)));

		// Panel refreshes.
		runtime.registerEvent(this.app.workspace.on("file-open", () => this.followActiveFile()));
		runtime.registerEvent(metadataCache.on("changed", () => this.refreshPanel()));
		runtime.registerEvent(
			vault.on("modify", (file) => {
				if (file === this.panelCanvas) this.refreshPanel();
			}),
		);
		runtime.registerEvent(vault.on("rename", () => this.refreshPanel()));
		runtime.registerEvent(
			vault.on("delete", (file) => {
				if (file === this.panelCanvas) this.panelCanvas = null;
				this.refreshPanel();
			}),
		);
	}

	/** Points the panel at the active file's area canvas, if it has one; otherwise keeps the current one. */
	private followActiveFile() {
		if (!this.sync) return;
		const canvas = canvasForFile(this.app, this.app.workspace.getActiveFile(), this.settings.rootFolder, this.sync);
		if (canvas && canvas !== this.panelCanvas) {
			this.panelCanvas = canvas;
			this.refreshPanel();
		}
	}

	private async rebuildPanel() {
		this.panelModel.set(
			await buildPanelState({
				app: this.app,
				settings: this.settings,
				sync: this.sync,
				steps: this.steps,
				store: this.store,
				registry: this.registry,
				timer: this.timer?.current ?? null,
				canvas: this.panelCanvas,
			}),
		);
	}

	private panelActions(): PanelActions {
		const fileAt = (path: string) => this.app.vault.getFileByPath(path);
		return {
			start: (path) => {
				const file = fileAt(path);
				if (file) void this.timer?.startOn(file);
			},
			togglePause: () => void this.timer?.togglePause(),
			stop: () => this.timer?.requestStop(),
			open: (path) => {
				const file = fileAt(path);
				if (file) void this.app.workspace.getLeaf(false).openFile(file);
			},
			setStatus: (path, status: Status) => {
				const file = fileAt(path);
				if (file) void this.steps.setStatus(file, status);
			},
			logTime: (stepId) => this.openManualEntry(stepId),
			showHistory: (stepId, title) => this.openHistory(stepId, title),
			newArea: () => this.newArea(),
			newStep: () => {
				const canvas = this.targetCanvas();
				if (canvas) this.newStep(canvas);
				else new Notice("Open an area canvas first.");
			},
		};
	}

	async openPanel() {
		const { workspace } = this.app;
		let leaf = workspace.getLeavesOfType(PANEL_VIEW_TYPE)[0];
		if (!leaf) {
			const right = workspace.getRightLeaf(false);
			if (!right) return;
			await right.setViewState({ type: PANEL_VIEW_TYPE, active: true });
			leaf = right;
		}
		await workspace.revealLeaf(leaf);
		this.refreshPanel();
	}

	/** Manual entry over every step, labeled with its area; preselects the given step. */
	private openManualEntry(preselected: string | null) {
		const timer = this.timer;
		if (!timer) return;
		const options = [...this.steps.all().entries()]
			.map(([id, file]) => {
				const area = this.registry?.get(id)?.area;
				const areaName = area ? area.slice(area.lastIndexOf("/") + 1) : null;
				return { id, title: areaName ? `${file.basename} (${areaName})` : file.basename };
			})
			.sort((x, y) => x.title.localeCompare(y.title));
		if (options.length === 0) {
			new Notice("No roadmap steps yet. Place notes on an area canvas.");
			return;
		}
		new ManualEntryModal(this.app, options, preselected, async (session) => {
			const overlaps = findOverlaps(timer.allSessions(), session);
			if (overlaps.length > 0 && !(await confirmOverlap(this.app, this.overlapRows(overlaps)))) return false;
			return timer.addSession(session);
		}).open();
	}

	/** Titles for overlap warnings. */
	private overlapRows(overlaps: Session[]) {
		return overlaps.map((o) => ({
			title: this.registry?.get(o.stepId)?.title ?? this.steps.findById(o.stepId)?.basename ?? "Unknown step",
			start: o.start,
			end: o.end,
		}));
	}

	private openHistory(stepId: string, title: string) {
		const timer = this.timer;
		if (!timer) return;
		new SessionHistoryModal(this.app, title, this.settings.timeFormat, {
			sessions: () => timer.sessionsFor(stepId),
			save: async (session) => {
				const overlaps = findOverlaps(timer.allSessions(), session, session.id);
				if (overlaps.length > 0 && !(await confirmOverlap(this.app, this.overlapRows(overlaps)))) return false;
				return timer.updateSession(session);
			},
			remove: (session) => timer.removeSession(session),
		}).open();
	}

	/** The area canvas "New step" adds to: the active one, else the one the panel shows. */
	private targetCanvas(): TFile | null {
		const active = this.app.workspace.getActiveFile();
		if (active && active.extension === "canvas" && this.sync?.isAreaCanvas(active)) return active;
		return this.panelCanvas;
	}

	private newArea() {
		new NamePromptModal(this.app, "New area", "e.g. Backend", validateName, async (name) => {
			const canvas = await createArea(this.app, this.settings.rootFolder, name);
			await this.app.workspace.getLeaf(false).openFile(canvas);
			this.panelCanvas = canvas;
			this.refreshPanel();
		}).open();
	}

	private newStep(canvas: TFile) {
		new NamePromptModal(this.app, `New step in ${canvas.basename}`, "e.g. HTTP basics", validateName, async (title) => {
			const note = await createStep(this.app, canvas, this.settings.rootFolder, title);
			new Notice(`Added "${note.basename}" to ${canvas.basename}.`);
			this.refreshPanel();
		}).open();
	}

	/** A file that fails to parse pauses that feature instead of being overwritten. */
	private async loadOrWarn<T extends { load(): Promise<void> }>(
		target: T,
		path: string,
		feature: string,
	): Promise<T | null> {
		try {
			await target.load();
			return target;
		} catch (e) {
			console.error(`[study-roadmap] could not load ${path}:`, e);
			new Notice(`Study Roadmap: could not read ${path}. ${feature} is paused until it is fixed.\n${(e as Error).message}`, 0);
			return null;
		}
	}

	private async loadPluginData() {
		const data = ((await this.loadData()) ?? {}) as PluginData;
		this.settings = {
			...DEFAULT_SETTINGS,
			...data.settings,
			statusColors: { ...DEFAULT_SETTINGS.statusColors, ...data.settings?.statusColors },
		};
		this.timerState = data.timer ?? null;
	}

	private async savePluginData() {
		const data: PluginData = { settings: this.settings, timer: this.timerState };
		await this.saveData(data);
	}

	/** Saves settings and refreshes what depends on them. `recolor` repaints every area canvas. */
	async saveSettings(options: { recolor?: boolean } = {}) {
		await this.savePluginData();
		if (options.recolor) await this.sync?.syncAll();
		this.refreshPanel();
	}

	private async saveTimerState(state: TimerState) {
		this.timerState = state;
		await this.savePluginData();
	}
}
