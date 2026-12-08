import { Notice, Plugin, TFile } from "obsidian";

// SPIKE: verify whether writing to an open .canvas file conflicts with Canvas autosave.
// See DESIGN.md › Riscos #1. Delete this file's spike commands once the question is answered.

interface CanvasNode {
	id: string;
	type: string;
	color?: string;
	file?: string;
}

interface CanvasData {
	nodes: CanvasNode[];
	edges: unknown[];
}

export default class StudyRoadmapPlugin extends Plugin {
	async onload() {
		this.addCommand({
			id: "spike-cycle-file-node-colors",
			name: "Spike: cycle color of file nodes in active canvas",
			callback: () => this.cycleColors(0),
		});

		this.addCommand({
			id: "spike-cycle-file-node-colors-delayed",
			name: "Spike: cycle colors after 3s (move a node meanwhile)",
			callback: () => {
				new Notice("Move/edit a node now: writing in 3s…");
				this.cycleColors(3000);
			},
		});
	}

	private async cycleColors(delayMs: number) {
		const file = this.app.workspace.getActiveFile();
		if (!(file instanceof TFile) || file.extension !== "canvas") {
			new Notice("Open a .canvas file first.");
			return;
		}
		if (delayMs > 0) await sleep(delayMs);

		let changed = 0;
		await this.app.vault.process(file, (raw) => {
			const data = JSON.parse(raw) as CanvasData;
			for (const node of data.nodes) {
				if (node.type !== "file") continue;
				const current = Number(node.color ?? "0");
				node.color = String((current % 6) + 1);
				changed++;
			}
			return JSON.stringify(data, null, "\t");
		});

		console.log(`[study-roadmap spike] wrote colors for ${changed} file nodes in ${file.path}`);
		new Notice(`Spike: recolored ${changed} file node(s). Check whether the view updated.`);
	}
}
