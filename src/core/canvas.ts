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

/**
 * Serializes in the same layout Obsidian writes: top-level keys indented with a
 * tab, one compact item per line inside arrays, no trailing newline. Keeps diffs
 * small when the vault is versioned.
 */
export function serializeCanvas(data: CanvasData): string {
	const entries = Object.entries(data).map(([key, value]) => {
		const name = JSON.stringify(key);
		if (!Array.isArray(value) || value.length === 0) return `\t${name}:${JSON.stringify(value)}`;
		const items = value.map((item) => `\t\t${JSON.stringify(item)}`).join(",\n");
		return `\t${name}:[\n${items}\n\t]`;
	});
	return entries.length === 0 ? "{}" : `{\n${entries.join(",\n")}\n}`;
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

export const NEW_NODE = { width: 400, height: 400, gap: 80 };

/**
 * Where to put a new file node: to the right of the last file node added
 * (roadmaps usually grow left to right), else of the rightmost node, else at the origin.
 */
export function nextNodePosition(data: CanvasData): { x: number; y: number } {
	const placed = data.nodes.filter(
		(n) => typeof n.x === "number" && typeof n.y === "number" && typeof n.width === "number",
	) as (CanvasNode & { x: number; y: number; width: number })[];
	if (placed.length === 0) return { x: 0, y: 0 };
	const files = placed.filter((n) => n.type === "file");
	const anchor = files.length > 0 ? files[files.length - 1] : placed.reduce((a, b) => (b.x + b.width > a.x + a.width ? b : a));
	return { x: anchor.x + anchor.width + NEW_NODE.gap, y: anchor.y };
}

/** Appends a file node for `path` at the next position. Mutates `data`; returns the node. */
export function addFileNode(data: CanvasData, path: string, id: string): CanvasNode {
	const { x, y } = nextNodePosition(data);
	const node: CanvasNode = { id, type: "file", file: path, x, y, width: NEW_NODE.width, height: NEW_NODE.height };
	data.nodes.push(node);
	return node;
}
