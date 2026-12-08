import { describe, expect, it } from "vitest";
import { addFileNode, nextNodePosition, parseCanvas } from "../src/core/canvas";
import { findOverlaps, Session } from "../src/core/session";
import { newStepContent, uniquePath, validateName } from "../src/core/step";

const s = (id: string, start: string, end: string): Session => ({
	id,
	stepId: "x",
	start: `2026-12-08T${start}:00-03:00`,
	end: `2026-12-08T${end}:00-03:00`,
	source: "timer",
});

describe("findOverlaps", () => {
	const sessions = [s("a", "10:00", "11:00"), s("b", "11:00", "12:00"), s("c", "09:00", "09:30")];
	const cand = (start: string, end: string) => ({ start: `2026-12-08T${start}:00-03:00`, end: `2026-12-08T${end}:00-03:00` });

	it("finds intersecting sessions in start order", () => {
		expect(findOverlaps(sessions, cand("10:30", "11:30")).map((x) => x.id)).toEqual(["a", "b"]);
	});
	it("treats touching ends as no overlap", () => {
		expect(findOverlaps(sessions, cand("09:30", "10:00"))).toEqual([]);
	});
	it("finds a session fully inside the candidate", () => {
		expect(findOverlaps(sessions, cand("08:00", "09:45")).map((x) => x.id)).toEqual(["c"]);
	});
	it("skips the session being edited", () => {
		expect(findOverlaps(sessions, cand("10:15", "10:45"), "a")).toEqual([]);
	});
	it("compares instants across offsets", () => {
		expect(findOverlaps(sessions, { start: "2026-12-08T13:30:00+00:00", end: "2026-12-08T13:45:00+00:00" }).map((x) => x.id)).toEqual(["a"]);
	});
});

describe("nextNodePosition / addFileNode", () => {
	it("starts at the origin on an empty canvas", () => {
		expect(nextNodePosition(parseCanvas(""))).toEqual({ x: 0, y: 0 });
	});

	it("goes right of the last file node", () => {
		const data = parseCanvas(
			JSON.stringify({
				nodes: [
					{ id: "1", type: "file", file: "a.md", x: 0, y: 0, width: 400, height: 400 },
					{ id: "2", type: "file", file: "b.md", x: -1000, y: 500, width: 300, height: 400 },
					{ id: "3", type: "text", text: "t", x: 2000, y: 0, width: 200, height: 100 },
				],
			}),
		);
		expect(nextNodePosition(data)).toEqual({ x: -620, y: 500 });
	});

	it("falls back to the rightmost node when there are no file nodes", () => {
		const data = parseCanvas(
			JSON.stringify({
				nodes: [
					{ id: "g", type: "group", x: 0, y: 0, width: 1000, height: 600 },
					{ id: "t", type: "text", x: 200, y: 50, width: 100, height: 100 },
				],
			}),
		);
		expect(nextNodePosition(data)).toEqual({ x: 1080, y: 0 });
	});

	it("appends a 400x400 file node", () => {
		const data = parseCanvas("");
		expect(addFileNode(data, "R/A/x.md", "n1")).toEqual({ id: "n1", type: "file", file: "R/A/x.md", x: 0, y: 0, width: 400, height: 400 });
		expect(data.nodes).toHaveLength(1);
	});
});

describe("validateName", () => {
	it("accepts normal names, including accents and spaces", () => {
		expect(validateName("Álgebra Linear 2")).toBeNull();
	});
	it.each(["", "   ", "a/b", "a:b", "what?", "[x]", ".hidden", "a#b"])("rejects %j", (name) => {
		expect(validateName(name)).not.toBeNull();
	});
});

describe("uniquePath", () => {
	it("numbers duplicates", () => {
		const taken = new Set(["R/A/HTTP.md", "R/A/HTTP 2.md"]);
		expect(uniquePath("R/A", "HTTP", "md", (p) => taken.has(p))).toBe("R/A/HTTP 3.md");
		expect(uniquePath("R/A", "SQL", "md", (p) => taken.has(p))).toBe("R/A/SQL.md");
		expect(uniquePath("", "Root", "canvas", () => false)).toBe("Root.canvas");
	});
});

describe("newStepContent", () => {
	it("has the step frontmatter", () => {
		expect(newStepContent("abc")).toBe("---\nroadmap-id: abc\nstatus: todo\n---\n\n");
	});
});
