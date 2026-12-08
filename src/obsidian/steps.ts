import { App, TFile } from "obsidian";
import { FM, readStatus, readStepId, Status } from "../core/step";
import type { Session } from "../core/session";
import { totalForStep, totalsByStep } from "../core/totals";

/** Finds step notes by `roadmap-id` and writes step frontmatter. */
export class StepFiles {
	constructor(private readonly app: App) {}

	idOf(file: TFile | null): string | null {
		if (!file || file.extension !== "md") return null;
		return readStepId(this.app.metadataCache.getFileCache(file)?.frontmatter);
	}

	statusOf(file: TFile): Status {
		return readStatus(this.app.metadataCache.getFileCache(file)?.frontmatter);
	}

	findById(id: string): TFile | null {
		for (const file of this.app.vault.getMarkdownFiles()) if (this.idOf(file) === id) return file;
		return null;
	}

	/** Every step note in the vault, by id. */
	all(): Map<string, TFile> {
		const steps = new Map<string, TFile>();
		for (const file of this.app.vault.getMarkdownFiles()) {
			const id = this.idOf(file);
			if (id) steps.set(id, file);
		}
		return steps;
	}

	async setStatus(file: TFile, status: Status): Promise<void> {
		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			fm[FM.status] = status;
		});
	}

	/** Rewrites `time-spent` (seconds) for one step if it differs from the log. */
	async refreshTimeSpent(stepId: string, sessions: readonly Session[]): Promise<void> {
		const file = this.findById(stepId);
		if (file) await this.writeTimeSpent(file, totalForStep(sessions, stepId));
	}

	/** Rewrites `time-spent` for every step note whose cached total is stale. */
	async refreshAllTimeSpent(sessions: readonly Session[]): Promise<void> {
		const totals = totalsByStep(sessions);
		for (const [id, file] of this.all()) await this.writeTimeSpent(file, totals.get(id) ?? 0);
	}

	private async writeTimeSpent(file: TFile, seconds: number): Promise<void> {
		const current = this.app.metadataCache.getFileCache(file)?.frontmatter?.[FM.timeSpent];
		if (current === seconds || (current === undefined && seconds === 0)) return;
		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			fm[FM.timeSpent] = seconds;
		});
	}
}
