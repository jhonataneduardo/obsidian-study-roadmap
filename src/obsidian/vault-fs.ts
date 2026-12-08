import { DataAdapter, normalizePath } from "obsidian";
import type { LogFs } from "../core/time-log";

/**
 * LogFs over Obsidian's DataAdapter. The adapter (not the Vault API) is needed
 * because the `.time-log` folder is hidden and therefore not in the vault index.
 */
export class VaultLogFs implements LogFs {
	constructor(private readonly adapter: DataAdapter) {}

	exists(path: string) {
		return this.adapter.exists(normalizePath(path));
	}

	read(path: string) {
		return this.adapter.read(normalizePath(path));
	}

	write(path: string, data: string) {
		return this.adapter.write(normalizePath(path), data);
	}

	async list(dir: string) {
		const { files } = await this.adapter.list(normalizePath(dir));
		return files.map((p) => p.slice(p.lastIndexOf("/") + 1));
	}

	mkdir(dir: string) {
		return this.adapter.mkdir(normalizePath(dir));
	}
}
