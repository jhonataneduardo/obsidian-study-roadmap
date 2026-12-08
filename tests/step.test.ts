import { describe, expect, it } from "vitest";
import {
	areaOf,
	basename,
	ensureStepFrontmatter,
	readStatus,
	readStepId,
	stepArea,
	validateRootFolder,
} from "../src/core/step";

describe("readStatus", () => {
	it("reads known statuses", () => {
		expect(readStatus({ status: "doing" })).toBe("doing");
	});
	it.each([[undefined], [null], [{}], [{ status: "wip" }], [{ status: 3 }]])("defaults %j to todo", (fm) => {
		expect(readStatus(fm as never)).toBe("todo");
	});
});

describe("readStepId", () => {
	it("reads and trims", () => {
		expect(readStepId({ "roadmap-id": " abc " })).toBe("abc");
	});
	it.each([[{}], [{ "roadmap-id": "" }], [{ "roadmap-id": 42 }], [undefined]])("is null for %j", (fm) => {
		expect(readStepId(fm as never)).toBeNull();
	});
});

describe("ensureStepFrontmatter", () => {
	it("adds id and status to empty frontmatter", () => {
		const fm: Record<string, unknown> = {};
		expect(ensureStepFrontmatter(fm, () => "new-id")).toEqual({ id: "new-id", changed: true });
		expect(fm).toEqual({ "roadmap-id": "new-id", status: "todo" });
	});

	it("keeps existing values, including statuses it does not know", () => {
		const fm: Record<string, unknown> = { "roadmap-id": "x", status: "wip", tags: ["a"] };
		expect(ensureStepFrontmatter(fm, () => "new-id")).toEqual({ id: "x", changed: false });
		expect(fm).toEqual({ "roadmap-id": "x", status: "wip", tags: ["a"] });
	});

	it("fills only what is missing", () => {
		const fm: Record<string, unknown> = { "roadmap-id": "x", status: "" };
		expect(ensureStepFrontmatter(fm, () => "new-id")).toEqual({ id: "x", changed: true });
		expect(fm.status).toBe("todo");
	});

	it("does not call makeId when an id exists", () => {
		ensureStepFrontmatter({ "roadmap-id": "x", status: "done" }, () => {
			throw new Error("should not be called");
		});
	});
});

describe("areaOf", () => {
	it.each([
		["Roadmaps/Backend/HTTP.md", "Roadmaps/Backend"],
		["Roadmaps/Backend/Phase 1/HTTP.md", "Roadmaps/Backend"],
		["Roadmaps/Backend/Backend.canvas", "Roadmaps/Backend"],
	])("%s → %s", (path, area) => {
		expect(areaOf(path, "Roadmaps")).toBe(area);
	});

	it.each([
		["Notes/HTTP.md"],
		["Roadmaps/loose.md"],
		["Roadmaps/.time-log/2026-12.json"],
		["RoadmapsOld/Backend/x.md"],
	])("%s is outside any area", (path) => {
		expect(areaOf(path, "Roadmaps")).toBeNull();
	});

	it("tolerates trailing slashes and nested roots", () => {
		expect(areaOf("Study/Roadmaps/Math/x.md", "Study/Roadmaps/")).toBe("Study/Roadmaps/Math");
	});

	it("supports the vault root as roadmaps root", () => {
		expect(areaOf("Math/x.md", "")).toBe("Math");
		expect(areaOf("x.md", "")).toBeNull();
	});
});

describe("stepArea", () => {
	it("prefers the note's own area", () => {
		expect(stepArea("Roadmaps/Math/x.md", "Roadmaps/Backend/B.canvas", "Roadmaps")).toBe("Roadmaps/Math");
	});
	it("falls back to the canvas area for notes outside any area", () => {
		expect(stepArea("Notes/x.md", "Roadmaps/Backend/B.canvas", "Roadmaps")).toBe("Roadmaps/Backend");
	});
});

describe("basename", () => {
	it.each([
		["a/b/HTTP basics.md", "HTTP basics"],
		["x.md", "x"],
		["a/.hidden", ".hidden"],
		["a/v1.2 notes.md", "v1.2 notes"],
	])("%s → %s", (path, name) => {
		expect(basename(path)).toBe(name);
	});
});


describe("validateRootFolder", () => {
	it.each(["Roadmaps", "Study/Roadmaps", "/Estudos/", "Área de estudo"])("accepts %j", (v) => {
		expect(validateRootFolder(v)).toBeNull();
	});
	it.each(["", "  ", "/", ".hidden", "a/.b", "a//b", "a:b", "x#y"])("rejects %j", (v) => {
		expect(validateRootFolder(v)).not.toBeNull();
	});
});
