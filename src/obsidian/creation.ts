import { App, normalizePath, TFile } from "obsidian";
import { addFileNode, parseCanvas, serializeCanvas } from "../core/canvas";
import { newId } from "../core/session";
import { areaOf, newStepContent, uniquePath } from "../core/step";

/** Random 16-hex id, the format Obsidian uses for canvas nodes. */
function canvasNodeId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(8));
	return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Creates `<root>/<name>/` with `<name>.canvas` inside. Throws if the area exists. */
export async function createArea(app: App, root: string, name: string): Promise<TFile> {
	const base = root.replace(/\/+$/, "");
	const folder = normalizePath(base === "" ? name : `${base}/${name}`);
	if (app.vault.getAbstractFileByPath(folder)) throw new Error(`"${folder}" already exists.`);
	if (base !== "" && !app.vault.getAbstractFileByPath(base)) await app.vault.createFolder(base);
	await app.vault.createFolder(folder);
	return app.vault.create(`${folder}/${name}.canvas`, serializeCanvas({ nodes: [], edges: [] }));
}

/**
 * Creates a step note in the canvas's area folder (with its frontmatter) and
 * places it on the canvas, right of the last step. Returns the new note.
 */
export async function createStep(app: App, canvas: TFile, root: string, title: string): Promise<TFile> {
	const area = areaOf(canvas.path, root.replace(/\/+$/, ""));
	if (!area) throw new Error("This canvas is not inside an area folder.");
	const path = uniquePath(area, title, "md", (p) => app.vault.getAbstractFileByPath(p) !== null);
	const note = await app.vault.create(path, newStepContent(newId()));
	await app.vault.process(canvas, (raw) => {
		const data = parseCanvas(raw);
		addFileNode(data, note.path, canvasNodeId());
		return serializeCanvas(data);
	});
	return note;
}
