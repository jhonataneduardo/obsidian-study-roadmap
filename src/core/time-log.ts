import { assertValidSession, Session, sessionMonth } from "./session";

/**
 * Minimal file access the log needs. The plugin implements it over Obsidian's
 * vault adapter; tests use an in-memory fake.
 */
export interface LogFs {
	exists(path: string): Promise<boolean>;
	read(path: string): Promise<string>;
	write(path: string, data: string): Promise<void>;
	/** File names (not paths) directly inside `dir`. */
	list(dir: string): Promise<string[]>;
	mkdir(dir: string): Promise<void>;
}

export interface LogFile {
	version: 1;
	sessions: Session[];
}

const MONTH_FILE = /^(\d{4}-\d{2})\.json$/;

export function parseLogFile(raw: string, label = "log file"): Session[] {
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch (e) {
		throw new Error(`${label}: invalid JSON (${(e as Error).message})`);
	}
	if (typeof data !== "object" || data === null || !Array.isArray((data as LogFile).sessions)) {
		throw new Error(`${label}: expected { "version": 1, "sessions": [...] }`);
	}
	const { version, sessions } = data as LogFile;
	if (version !== 1) throw new Error(`${label}: unsupported version ${String(version)}`);
	sessions.forEach((s, i) => {
		try {
			assertValidSession(s);
		} catch (e) {
			throw new Error(`${label}: session #${i}: ${(e as Error).message}`);
		}
	});
	return sessions;
}

export function serializeLogFile(sessions: readonly Session[]): string {
	const sorted = [...sessions].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
	const file: LogFile = { version: 1, sessions: sorted };
	return JSON.stringify(file, null, "\t") + "\n";
}

/**
 * Sessions split into one JSON file per month (`<dir>/YYYY-MM.json`), keyed by the
 * month each session started in. Keeps everything in memory after `load()` and only
 * rewrites the month files a change touches.
 *
 * A file that fails to parse aborts `load()`: the store never overwrites data it
 * could not read.
 */
export class TimeLogStore {
	private byMonth = new Map<string, Session[]>();
	private loaded = false;

	constructor(
		private readonly fs: LogFs,
		private readonly dir: string,
	) {}

	async load(): Promise<void> {
		const byMonth = new Map<string, Session[]>();
		if (await this.fs.exists(this.dir)) {
			for (const name of await this.fs.list(this.dir)) {
				const match = MONTH_FILE.exec(name);
				if (!match) continue;
				const path = this.pathFor(match[1]);
				byMonth.set(match[1], parseLogFile(await this.fs.read(path), path));
			}
		}
		this.byMonth = byMonth;
		this.loaded = true;
	}

	all(): Session[] {
		this.assertLoaded();
		return [...this.byMonth.values()].flat();
	}

	forStep(stepId: string): Session[] {
		return this.all()
			.filter((s) => s.stepId === stepId)
			.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
	}

	get(id: string): Session | undefined {
		return this.all().find((s) => s.id === id);
	}

	async add(session: Session): Promise<void> {
		this.assertLoaded();
		assertValidSession(session);
		if (this.get(session.id)) throw new Error(`Session ${session.id} already exists`);
		const month = sessionMonth(session);
		this.monthList(month).push(session);
		await this.flush([month]);
	}

	/** Replaces a session by id. If its start moved to another month, it moves files. */
	async update(session: Session): Promise<void> {
		this.assertLoaded();
		assertValidSession(session);
		const oldMonth = this.findMonth(session.id);
		if (!oldMonth) throw new Error(`Session ${session.id} not found`);
		const newMonth = sessionMonth(session);

		const oldList = this.monthList(oldMonth);
		const index = oldList.findIndex((s) => s.id === session.id);
		if (oldMonth === newMonth) {
			oldList[index] = session;
			await this.flush([oldMonth]);
		} else {
			oldList.splice(index, 1);
			this.monthList(newMonth).push(session);
			await this.flush([oldMonth, newMonth]);
		}
	}

	async remove(id: string): Promise<void> {
		this.assertLoaded();
		const month = this.findMonth(id);
		if (!month) throw new Error(`Session ${id} not found`);
		const list = this.monthList(month);
		list.splice(
			list.findIndex((s) => s.id === id),
			1,
		);
		await this.flush([month]);
	}

	private pathFor(month: string): string {
		return `${this.dir}/${month}.json`;
	}

	private monthList(month: string): Session[] {
		let list = this.byMonth.get(month);
		if (!list) {
			list = [];
			this.byMonth.set(month, list);
		}
		return list;
	}

	private findMonth(id: string): string | undefined {
		for (const [month, list] of this.byMonth) if (list.some((s) => s.id === id)) return month;
		return undefined;
	}

	private async flush(months: string[]): Promise<void> {
		if (!(await this.fs.exists(this.dir))) await this.fs.mkdir(this.dir);
		for (const month of months) {
			await this.fs.write(this.pathFor(month), serializeLogFile(this.monthList(month)));
		}
	}

	private assertLoaded(): void {
		if (!this.loaded) throw new Error("TimeLogStore.load() must be called first");
	}
}
