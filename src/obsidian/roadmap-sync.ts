import { App, debounce, Debouncer, TAbstractFile, TFile, TFolder } from "obsidian";
import { markdownFileNodes, parseCanvas, recolorCanvasText } from "../core/canvas";
import { newId } from "../core/session";
import { StepRegistry } from "../core/step-registry";
import { areaOf, basename, ensureStepFrontmatter, readStatus, readStepId, stepArea, Status } from "../core/step";
import type { StudyRoadmapSettings } from "../settings";

const LOG = "[study-roadmap]";

/**
 * Keeps roadmap canvases and step notes consistent:
 * - notes placed on an area canvas get the step frontmatter they lack;
 * - every step is recorded in the registry (area + title);
 * - node colors follow each note's `status` (frontmatter → canvas, one way).
 */
export class RoadmapSync {
	private canvasDebouncers = new Map<string, Debouncer<[], void>>();

	constructor(
		private readonly app: App,
		private readonly settings: () => StudyRoadmapSettings,
		private readonly registry: StepRegistry | null,
	) {}

	private get root(): string {
		return this.settings().rootFolder.replace(/\/+$/, "");
	}

	/** Canvases inside an area folder. */
	areaCanvases(): TFile[] {
		return this.app.vault.getFiles().filter((f) => f.extension === "canvas" && areaOf(f.path, this.root) !== null);
	}

	isAreaCanvas(file: TAbstractFile): file is TFile {
		return file instanceof TFile && file.extension === "canvas" && areaOf(file.path, this.root) !== null;
	}

	/** Step notes (with a roadmap-id) placed on a canvas, in canvas order. */
	async stepsOnCanvas(canvas: TFile): Promise<TFile[]> {
		try {
			const paths = markdownFileNodes(parseCanvas(await this.app.vault.cachedRead(canvas)));
			return paths
				.map((p) => this.app.vault.getFileByPath(p))
				.filter((f): f is TFile => f !== null && readStepId(this.app.metadataCache.getFileCache(f)?.frontmatter) !== null);
		} catch {
			return [];
		}
	}

	async syncAll(): Promise<void> {
		for (const canvas of this.areaCanvases()) await this.syncCanvas(canvas);
	}

	/** Debounced syncCanvas: the Canvas view saves on every drag, so wait for it to settle. */
	scheduleCanvas(file: TFile): void {
		let run = this.canvasDebouncers.get(file.path);
		if (!run) {
			run = debounce(() => void this.syncCanvas(file), 500, true);
			this.canvasDebouncers.set(file.path, run);
		}
		run();
	}

	async syncCanvas(canvas: TFile): Promise<void> {
		let paths: string[];
		try {
			paths = markdownFileNodes(parseCanvas(await this.app.vault.cachedRead(canvas)));
		} catch (e) {
			console.warn(`${LOG} skipping unreadable canvas ${canvas.path}:`, e);
			return;
		}

		const colors = new Map<string, string>();
		for (const path of paths) {
			const note = this.app.vault.getFileByPath(path);
			if (!note) continue;
			const { id, status } = await this.ensureStep(note);
			const area = stepArea(note.path, canvas.path, this.root);
			if (area) await this.registry?.upsert(id, { area, title: note.basename });
			colors.set(path, this.settings().statusColors[status]);
		}
		await this.recolor(canvas, colors);
	}

	/** Frontmatter changed: push the note's status color to every area canvas showing it. */
	async onNoteChanged(note: TFile): Promise<void> {
		const frontmatter = this.app.metadataCache.getFileCache(note)?.frontmatter;
		const id = readStepId(frontmatter);
		if (!id) return;

		const color = this.settings().statusColors[readStatus(frontmatter)];
		const colors = new Map([[note.path, color]]);
		for (const canvas of this.areaCanvases()) {
			const raw = await this.app.vault.cachedRead(canvas);
			if (raw.includes(JSON.stringify(note.path))) await this.recolor(canvas, colors, raw);
		}

		const known = this.registry?.get(id);
		const area = areaOf(note.path, this.root) ?? known?.area;
		if (area) await this.registry?.upsert(id, { area, title: note.basename });
	}

	async onRename(file: TAbstractFile, oldPath: string): Promise<void> {
		if (file instanceof TFolder) {
			// Was it an area folder (a direct child of the root)?
			if (areaOf(`${oldPath}/x`, this.root) === oldPath) {
				const newArea = areaOf(`${file.path}/x`, this.root);
				if (newArea) await this.registry?.renameArea(oldPath, newArea);
			}
			return;
		}
		if (file instanceof TFile && file.extension === "md") {
			const id = readStepId(this.app.metadataCache.getFileCache(file)?.frontmatter);
			if (!id) return;
			const area = areaOf(file.path, this.root) ?? this.registry?.get(id)?.area;
			if (area) await this.registry?.upsert(id, { area, title: basename(file.path) });
		}
	}

	/** Adds missing step frontmatter. Returns the step id and its status. */
	private async ensureStep(note: TFile): Promise<{ id: string; status: Status }> {
		const cached = this.app.metadataCache.getFileCache(note)?.frontmatter ?? {};
		const probe = { ...cached };
		const { id, changed } = ensureStepFrontmatter(probe, () => "probe");
		if (!changed) return { id, status: readStatus(cached) };

		let result = { id: "", status: "todo" as Status };
		await this.app.fileManager.processFrontMatter(note, (fm: Record<string, unknown>) => {
			const ensured = ensureStepFrontmatter(fm, newId);
			result = { id: ensured.id, status: readStatus(fm) };
		});
		return result;
	}

	/** Writes new node colors only when something differs, so no modify event loops. */
	private async recolor(canvas: TFile, colors: Map<string, string>, raw?: string): Promise<void> {
		if (colors.size === 0) return;
		try {
			const current = raw ?? (await this.app.vault.cachedRead(canvas));
			if (recolorCanvasText(current, colors) === null) return;
			await this.app.vault.process(canvas, (text) => recolorCanvasText(text, colors) ?? text);
		} catch (e) {
			console.warn(`${LOG} could not recolor ${canvas.path}:`, e);
		}
	}
}
