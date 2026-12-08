/**
 * Step frontmatter and area rules. Pure functions, no Obsidian dependency.
 */

export const STATUSES = ["todo", "doing", "done", "review"] as const;
export type Status = (typeof STATUSES)[number];

export const FM = {
	id: "roadmap-id",
	status: "status",
	timeSpent: "time-spent",
	estimate: "estimate",
} as const;

export function isStatus(value: unknown): value is Status {
	return typeof value === "string" && (STATUSES as readonly string[]).includes(value);
}

/** The step's status; unknown or missing values read as "todo" (but are not rewritten). */
export function readStatus(frontmatter: Record<string, unknown> | undefined | null): Status {
	const value = frontmatter?.[FM.status];
	return isStatus(value) ? value : "todo";
}

export function readStepId(frontmatter: Record<string, unknown> | undefined | null): string | null {
	const value = frontmatter?.[FM.id];
	return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

/**
 * Fills in the frontmatter a step needs, mutating `frontmatter` in place
 * (the shape Obsidian's processFrontMatter expects). Existing values are kept;
 * a status the plugin doesn't know is left alone. Returns the step id and
 * whether anything was added.
 */
export function ensureStepFrontmatter(
	frontmatter: Record<string, unknown>,
	makeId: () => string,
): { id: string; changed: boolean } {
	let changed = false;
	let id = readStepId(frontmatter);
	if (!id) {
		id = makeId();
		frontmatter[FM.id] = id;
		changed = true;
	}
	if (frontmatter[FM.status] === undefined || frontmatter[FM.status] === null || frontmatter[FM.status] === "") {
		frontmatter[FM.status] = "todo";
		changed = true;
	}
	return { id, changed };
}

/**
 * Area folder for a path under the roadmaps root: `<root>/<first segment>`.
 * Returns null for paths outside the root, files directly in the root, and the
 * hidden `.time-log` folder.
 */
export function areaOf(path: string, root: string): string | null {
	const base = trimSlashes(root);
	const prefix = base === "" ? "" : base + "/";
	if (!path.startsWith(prefix)) return null;
	const rest = path.slice(prefix.length);
	const slash = rest.indexOf("/");
	if (slash <= 0) return null;
	const first = rest.slice(0, slash);
	if (first.startsWith(".")) return null;
	return prefix + first;
}

/**
 * The area a step counts toward: the folder its note lives in, or, for a note
 * kept outside any area, the area of the canvas it was placed on.
 */
export function stepArea(notePath: string, canvasPath: string, root: string): string | null {
	return areaOf(notePath, root) ?? areaOf(canvasPath, root);
}

export function basename(path: string): string {
	const name = path.slice(path.lastIndexOf("/") + 1);
	const dot = name.lastIndexOf(".");
	return dot > 0 ? name.slice(0, dot) : name;
}

function trimSlashes(path: string): string {
	return path.replace(/^\/+|\/+$/g, "");
}
