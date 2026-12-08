import { describe, expect, it } from "vitest";
import { applyColors, markdownFileNodes, parseCanvas, recolorCanvasText, serializeCanvas } from "../src/core/canvas";

const canvas = () =>
	parseCanvas(
		JSON.stringify({
			nodes: [
				{ id: "1", type: "file", file: "Roadmaps/B/HTTP.md", x: 0, y: 0, width: 400, height: 400 },
				{ id: "2", type: "file", file: "Roadmaps/B/SQL.md", color: "4", x: 500, y: 0 },
				{ id: "3", type: "text", text: "Phase 1", color: "1" },
				{ id: "4", type: "file", file: "Roadmaps/B/diagram.png" },
				{ id: "5", type: "file", file: "Roadmaps/B/HTTP.md" },
				{ id: "6", type: "group", label: "G" },
			],
			edges: [{ id: "e1", fromNode: "1", toNode: "2" }],
			customTopLevel: true,
		}),
	);

describe("parseCanvas", () => {
	it("treats an empty file as an empty canvas", () => {
		expect(parseCanvas("")).toEqual({ nodes: [], edges: [] });
		expect(parseCanvas("{}")).toEqual({ nodes: [], edges: [] });
	});

	it("throws on invalid JSON", () => {
		expect(() => parseCanvas("{oops")).toThrow();
	});
});

describe("markdownFileNodes", () => {
	it("lists markdown file nodes once each, ignoring text, groups and non-md files", () => {
		expect(markdownFileNodes(canvas())).toEqual(["Roadmaps/B/HTTP.md", "Roadmaps/B/SQL.md"]);
	});
});

describe("applyColors", () => {
	it("colors every node of a file, removes color for empty, leaves others alone", () => {
		const data = canvas();
		const changed = applyColors(
			data,
			new Map([
				["Roadmaps/B/HTTP.md", "5"],
				["Roadmaps/B/SQL.md", ""],
			]),
		);
		expect(changed).toBe(3);
		expect(data.nodes[0].color).toBe("5");
		expect(data.nodes[4].color).toBe("5");
		expect(data.nodes[1]).not.toHaveProperty("color");
		expect(data.nodes[2].color).toBe("1");
	});

	it("reports zero when colors already match", () => {
		expect(applyColors(canvas(), new Map([["Roadmaps/B/SQL.md", "4"]]))).toBe(0);
	});
});

describe("recolorCanvasText", () => {
	it("returns null when nothing changes", () => {
		const raw = serializeCanvas(canvas());
		expect(recolorCanvasText(raw, new Map([["Roadmaps/B/SQL.md", "4"]]))).toBeNull();
	});

	it("preserves positions, edges and unknown fields", () => {
		const out = JSON.parse(recolorCanvasText(serializeCanvas(canvas()), new Map([["Roadmaps/B/HTTP.md", "3"]]))!);
		expect(out.nodes[0]).toMatchObject({ x: 0, y: 0, width: 400, height: 400, color: "3" });
		expect(out.edges).toEqual([{ id: "e1", fromNode: "1", toNode: "2" }]);
		expect(out.customTopLevel).toBe(true);
	});
});

describe("serializeCanvas", () => {
	it("writes the same layout Obsidian does", () => {
		const obsidian = [
			"{",
			'\t"nodes":[',
			'\t\t{"id":"a","type":"file","file":"Roadmaps/M/Á.md","x":-500,"y":-720,"width":400,"height":400,"color":"5"},',
			'\t\t{"id":"b","type":"text","text":"x\\ny","x":0,"y":0,"width":250,"height":60}',
			"\t],",
			'\t"edges":[',
			'\t\t{"id":"e","fromNode":"b","fromSide":"right","toNode":"a","toSide":"left"}',
			"\t]",
			"}",
		].join("\n");
		expect(serializeCanvas(parseCanvas(obsidian))).toBe(obsidian);
	});

	it("writes empty arrays inline, like a new Obsidian canvas", () => {
		expect(serializeCanvas(parseCanvas(""))).toBe('{\n\t"nodes":[],\n\t"edges":[]\n}');
	});

	it("keeps unknown top-level fields and round-trips", () => {
		const data = canvas();
		expect(parseCanvas(serializeCanvas(data))).toEqual(data);
	});

	it("only changes the recolored line", () => {
		const before = serializeCanvas(canvas());
		const after = recolorCanvasText(before, new Map([["Roadmaps/B/SQL.md", "2"]]))!;
		const diff = after.split("\n").filter((line, i) => line !== before.split("\n")[i]);
		expect(diff).toHaveLength(1);
		expect(diff[0]).toContain('"color":"2"');
	});
});
