import type { LogFs } from "./time-log";

/** Last known facts about a step, kept so its time stays attributable after the note is gone. */
export interface StepRecord {
	/** Area folder path, e.g. "Roadmaps/Backend". */
	area: string;
	/** Last known note title (basename without extension). */
	title: string;
}

interface RegistryFile {
	version: 1;
	steps: Record<string, StepRecord>;
}

export function parseRegistry(raw: string, label = "steps.json"): Map<string, StepRecord> {
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch (e) {
		throw new Error(`${label}: invalid JSON (${(e as Error).message})`);
	}
	const file = data as RegistryFile;
	if (typeof file !== "object" || file === null || typeof file.steps !== "object" || file.steps === null) {
		throw new Error(`${label}: expected { "version": 1, "steps": {...} }`);
	}
	if (file.version !== 1) throw new Error(`${label}: unsupported version ${String(file.version)}`);

	const steps = new Map<string, StepRecord>();
	for (const [id, rec] of Object.entries(file.steps)) {
		if (typeof rec?.area !== "string" || typeof rec?.title !== "string") {
			throw new Error(`${label}: step ${id} must have string "area" and "title"`);
		}
		steps.set(id, { area: rec.area, title: rec.title });
	}
	return steps;
}

export function serializeRegistry(steps: ReadonlyMap<string, StepRecord>): string {
	const sorted = Object.fromEntries([...steps.entries()].sort(([a], [b]) => a.localeCompare(b)));
	const file: RegistryFile = { version: 1, steps: sorted };
	return JSON.stringify(file, null, "\t") + "\n";
}

/**
 * Registry of every step the plugin has seen: stepId → area folder + title.
 * Written only when something actually changes. Like TimeLogStore, it refuses to
 * load (and therefore to overwrite) a file it cannot parse.
 */
export class StepRegistry {
	private steps = new Map<string, StepRecord>();
	private loaded = false;

	constructor(
		private readonly fs: LogFs,
		private readonly dir: string,
	) {}

	get path(): string {
		return `${this.dir}/steps.json`;
	}

	async load(): Promise<void> {
		this.steps = (await this.fs.exists(this.path))
			? parseRegistry(await this.fs.read(this.path), this.path)
			: new Map();
		this.loaded = true;
	}

	get(stepId: string): StepRecord | undefined {
		this.assertLoaded();
		return this.steps.get(stepId);
	}

	/** Records the step's current area and title. Returns true if anything was written. */
	async upsert(stepId: string, record: StepRecord): Promise<boolean> {
		this.assertLoaded();
		const current = this.steps.get(stepId);
		if (current && current.area === record.area && current.title === record.title) return false;
		this.steps.set(stepId, { area: record.area, title: record.title });
		await this.flush();
		return true;
	}

	/** Ids registered in `area` whose notes are not among `existingIds`. */
	removedIn(area: string, existingIds: Iterable<string>): string[] {
		this.assertLoaded();
		const existing = new Set(existingIds);
		return [...this.steps.entries()]
			.filter(([id, rec]) => rec.area === area && !existing.has(id))
			.map(([id]) => id);
	}

	/** Follows an area folder rename (including its subfolders). Returns how many steps moved. */
	async renameArea(oldArea: string, newArea: string): Promise<number> {
		this.assertLoaded();
		let moved = 0;
		for (const rec of this.steps.values()) {
			if (rec.area === oldArea) rec.area = newArea;
			else if (rec.area.startsWith(oldArea + "/")) rec.area = newArea + rec.area.slice(oldArea.length);
			else continue;
			moved++;
		}
		if (moved > 0) await this.flush();
		return moved;
	}

	private async flush(): Promise<void> {
		if (!(await this.fs.exists(this.dir))) await this.fs.mkdir(this.dir);
		await this.fs.write(this.path, serializeRegistry(this.steps));
	}

	private assertLoaded(): void {
		if (!this.loaded) throw new Error("StepRegistry.load() must be called first");
	}
}
