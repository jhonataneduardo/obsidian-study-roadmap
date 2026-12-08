import { beforeEach, describe, expect, it } from "vitest";
import { parseRegistry, serializeRegistry, StepRegistry } from "../src/core/step-registry";
import { MemoryFs } from "./memory-fs";

const DIR = "Roadmaps/.time-log";
const PATH = `${DIR}/steps.json`;

describe("parseRegistry / serializeRegistry", () => {
	it("round-trips", () => {
		const steps = new Map([["b", { area: "Roadmaps/Backend", title: "HTTP" }]]);
		expect(parseRegistry(serializeRegistry(steps))).toEqual(steps);
	});

	it("rejects invalid JSON, wrong shape, version and bad records", () => {
		expect(() => parseRegistry("{x")).toThrow(/invalid JSON/);
		expect(() => parseRegistry("[]")).toThrow(/expected/);
		expect(() => parseRegistry('{"version":2,"steps":{}}')).toThrow(/unsupported version/);
		expect(() => parseRegistry('{"version":1,"steps":{"a":{"area":1}}}')).toThrow(/step a/);
	});
});

describe("StepRegistry", () => {
	let fs: MemoryFs;
	let reg: StepRegistry;

	beforeEach(async () => {
		fs = new MemoryFs();
		reg = new StepRegistry(fs, DIR);
		await reg.load();
	});

	it("requires load()", () => {
		expect(() => new StepRegistry(fs, DIR).get("a")).toThrow(/load\(\)/);
	});

	it("records and persists steps", async () => {
		expect(await reg.upsert("a", { area: "Roadmaps/Backend", title: "HTTP" })).toBe(true);
		const fresh = new StepRegistry(fs, DIR);
		await fresh.load();
		expect(fresh.get("a")).toEqual({ area: "Roadmaps/Backend", title: "HTTP" });
	});

	it("does not write when nothing changed", async () => {
		await reg.upsert("a", { area: "Roadmaps/Backend", title: "HTTP" });
		fs.writes = [];
		expect(await reg.upsert("a", { area: "Roadmaps/Backend", title: "HTTP" })).toBe(false);
		expect(fs.writes).toEqual([]);
	});

	it("updates title and area changes", async () => {
		await reg.upsert("a", { area: "Roadmaps/Backend", title: "HTTP" });
		expect(await reg.upsert("a", { area: "Roadmaps/Web", title: "HTTP basics" })).toBe(true);
		expect(reg.get("a")).toEqual({ area: "Roadmaps/Web", title: "HTTP basics" });
	});

	it("finds removed steps of an area", async () => {
		await reg.upsert("a", { area: "Roadmaps/Backend", title: "HTTP" });
		await reg.upsert("b", { area: "Roadmaps/Backend", title: "SQL" });
		await reg.upsert("c", { area: "Roadmaps/Math", title: "Limits" });
		expect(reg.removedIn("Roadmaps/Backend", ["a"])).toEqual(["b"]);
		expect(reg.removedIn("Roadmaps/Backend", ["a", "b"])).toEqual([]);
	});

	it("follows area renames, including subfolders, without touching look-alike prefixes", async () => {
		await reg.upsert("a", { area: "Roadmaps/Back", title: "x" });
		await reg.upsert("b", { area: "Roadmaps/Back/Phase 1", title: "y" });
		await reg.upsert("c", { area: "Roadmaps/Backend", title: "z" });
		expect(await reg.renameArea("Roadmaps/Back", "Roadmaps/Server")).toBe(2);
		expect(reg.get("a")?.area).toBe("Roadmaps/Server");
		expect(reg.get("b")?.area).toBe("Roadmaps/Server/Phase 1");
		expect(reg.get("c")?.area).toBe("Roadmaps/Backend");
	});

	it("does not write on a rename that matches nothing", async () => {
		fs.writes = [];
		expect(await reg.renameArea("Roadmaps/Nope", "Roadmaps/X")).toBe(0);
		expect(fs.writes).toEqual([]);
	});

	it("refuses to load a corrupt file and leaves it intact", async () => {
		fs.files.set(PATH, "{corrupt");
		await expect(reg.load()).rejects.toThrow(/steps\.json/);
		expect(fs.files.get(PATH)).toBe("{corrupt");
	});
});
