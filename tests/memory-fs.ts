import type { LogFs } from "../src/core/time-log";

/** In-memory LogFs. A folder exists if it was created or has files under it. */
export class MemoryFs implements LogFs {
	files = new Map<string, string>();
	dirs = new Set<string>();
	writes: string[] = [];

	async exists(path: string) {
		return (
			this.files.has(path) || this.dirs.has(path) || [...this.files.keys()].some((p) => p.startsWith(path + "/"))
		);
	}
	async read(path: string) {
		const data = this.files.get(path);
		if (data === undefined) throw new Error(`ENOENT ${path}`);
		return data;
	}
	async write(path: string, data: string) {
		this.files.set(path, data);
		this.writes.push(path);
	}
	async list(dir: string) {
		return [...this.files.keys()].filter((p) => p.startsWith(dir + "/")).map((p) => p.slice(dir.length + 1));
	}
	async mkdir(dir: string) {
		this.dirs.add(dir);
	}
}
