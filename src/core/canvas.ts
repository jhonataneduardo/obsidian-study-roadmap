/**
 * Reading and recoloring JSON Canvas files (https://jsoncanvas.org).
 * Unknown fields are preserved untouched.
 */

export interface CanvasNode {
	id: string;
	type: string;
	file?: string;
	color?: string;
	[key: string]: unknown;
}

export interface CanvasData {
	nodes: CanvasNode[];
	edges: unknown[];
	[key: string]: unknown;
}

/** Parses a .canvas file. An empty file (a brand-new canvas) is an empty canvas. */
export function parseCanvas(raw: string): CanvasData {
	if (raw.trim() === "") return { nodes: [], edges: [] };
	const data = JSON.parse(raw) as Partial<CanvasData>;
	return { ...data, nodes: Array.isArray(data.nodes) ? data.nodes : [], edges: Array.isArray(data.edges) ? data.edges : [] };
}

export function serializeCanvas(data: CanvasData): string {
	return JSON.stringify(data, null, "\t");
}

/** Paths of markdown notes placed on the canvas as file nodes (deduplicated, in order). */
export function markdownFileNodes(data: CanvasData): string[] {
	const seen = new Set<string>();
	for (const node of data.nodes) {
		if (node.type === "file" && typeof node.file === "string" && node.file.endsWith(".md")) seen.add(node.file);
	}
	return [...seen];
}

/**
 * Sets the color of every file node whose path is in `colors`. An empty color
 * removes the field (the canvas default). Mutates `data`; returns how many nodes changed.
 */
export function applyColors(data: CanvasData, colors: ReadonlyMap<string, string>): number {
	let changed = 0;
	for (const node of data.nodes) {
		if (node.type !== "file" || typeof node.file !== "string" || !colors.has(node.file)) continue;
		const wanted = colors.get(node.file)!;
		const current = node.color ?? "";
		if (current === wanted) continue;
		if (wanted === "") delete node.color;
		else node.color = wanted;
		changed++;
	}
	return changed;
}

/**
 * Recolors raw canvas text. Returns the new text, or null when nothing changes,
 * so callers can skip the write (and the modify event it would trigger).
 */
export function recolorCanvasText(raw: string, colors: ReadonlyMap<string, string>): string | null {
	const data = parseCanvas(raw);
	return applyColors(data, colors) > 0 ? serializeCanvas(data) : null;
}
