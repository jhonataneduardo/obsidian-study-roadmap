import { Notice, Plugin, TFile } from "obsidian";
import { StepRegistry } from "./core/step-registry";
import { TimeLogStore } from "./core/time-log";
import type { TimerState } from "./core/timer";
import { RoadmapSync } from "./obsidian/roadmap-sync";
import { StepFiles } from "./obsidian/steps";
import { StepPickerModal } from "./obsidian/modals";
import { TimerController } from "./obsidian/timer-controller";
import { VaultLogFs } from "./obsidian/vault-fs";
import { DEFAULT_SETTINGS, StudyRoadmapSettings, timeLogDir } from "./settings";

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

	async onload() {
		await this.loadPluginData();
		this.steps = new StepFiles(this.app);
		const statusBarEl = this.addStatusBarItem();
		statusBarEl.hide();

		this.app.workspace.onLayoutReady(async () => {
			const fs = new VaultLogFs(this.app.vault.adapter);
			const dir = timeLogDir(this.settings);
			this.registry = await this.loadOrWarn(new StepRegistry(fs, dir), `${dir}/steps.json`, "Step tracking");
			this.store = await this.loadOrWarn(new TimeLogStore(fs, dir), dir, "Time tracking");

			this.sync = new RoadmapSync(this.app, () => this.settings, this.registry);
			this.registerEvents();

			if (this.store) {
				this.timer = new TimerController(
					this.app,
					this.timerState,
					this.store,
					this.steps,
					this.registry,
					() => this.settings,
					(state) => this.saveTimerState(state),
					statusBarEl,
				);
				this.registerInterval(window.setInterval(() => this.timer?.tick(), 1000));
			}

			await this.sync.syncAll();
			if (this.store) await this.steps.refreshAllTimeSpent(this.store.all());
		});

		this.registerCommands();
	}

	private registerCommands() {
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

	private registerEvents() {
		const sync = this.sync!;
		const { vault, metadataCache } = this.app;

		this.registerEvent(
			vault.on("modify", (file) => {
				if (sync.isAreaCanvas(file)) sync.scheduleCanvas(file);
			}),
		);
		this.registerEvent(
			vault.on("create", (file) => {
				if (sync.isAreaCanvas(file)) sync.scheduleCanvas(file);
			}),
		);
		this.registerEvent(
			metadataCache.on("changed", (file) => {
				if (file instanceof TFile && file.extension === "md") void sync.onNoteChanged(file);
			}),
		);
		this.registerEvent(vault.on("rename", (file, oldPath) => void sync.onRename(file, oldPath)));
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

	async saveSettings() {
		await this.savePluginData();
	}

	private async saveTimerState(state: TimerState) {
		this.timerState = state;
		await this.savePluginData();
	}
}
