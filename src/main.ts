import { Notice, Plugin, TFile } from "obsidian";
import { StepRegistry } from "./core/step-registry";
import { RoadmapSync } from "./obsidian/roadmap-sync";
import { VaultLogFs } from "./obsidian/vault-fs";
import { DEFAULT_SETTINGS, StudyRoadmapSettings, timeLogDir } from "./settings";

export default class StudyRoadmapPlugin extends Plugin {
	settings: StudyRoadmapSettings = DEFAULT_SETTINGS;
	registry: StepRegistry | null = null;
	sync!: RoadmapSync;

	async onload() {
		await this.loadSettings();

		this.app.workspace.onLayoutReady(async () => {
			this.registry = await this.loadRegistry();
			this.sync = new RoadmapSync(this.app, () => this.settings, this.registry);
			this.registerEvents();
			await this.sync.syncAll();
		});

		this.addCommand({
			id: "resync-roadmaps",
			name: "Resync all roadmaps",
			callback: async () => {
				await this.sync?.syncAll();
				new Notice("Study Roadmap: roadmaps resynced.");
			},
		});
	}

	private registerEvents() {
		const { vault, metadataCache } = this.app;

		this.registerEvent(
			vault.on("modify", (file) => {
				if (this.sync.isAreaCanvas(file)) this.sync.scheduleCanvas(file);
			}),
		);
		this.registerEvent(
			vault.on("create", (file) => {
				if (this.sync.isAreaCanvas(file)) this.sync.scheduleCanvas(file);
			}),
		);
		this.registerEvent(
			metadataCache.on("changed", (file) => {
				if (file instanceof TFile && file.extension === "md") void this.sync.onNoteChanged(file);
			}),
		);
		this.registerEvent(vault.on("rename", (file, oldPath) => void this.sync.onRename(file, oldPath)));
	}

	/** A corrupt registry disables registry updates rather than overwriting the file. */
	private async loadRegistry(): Promise<StepRegistry | null> {
		const registry = new StepRegistry(new VaultLogFs(this.app.vault.adapter), timeLogDir(this.settings));
		try {
			await registry.load();
			return registry;
		} catch (e) {
			console.error("[study-roadmap] could not load step registry:", e);
			new Notice(`Study Roadmap: could not read ${registry.path}. Step tracking is paused until it is fixed.`, 0);
			return null;
		}
	}

	async loadSettings() {
		const saved = (await this.loadData()) as Partial<StudyRoadmapSettings> | null;
		this.settings = {
			...DEFAULT_SETTINGS,
			...saved,
			statusColors: { ...DEFAULT_SETTINGS.statusColors, ...saved?.statusColors },
		};
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}
