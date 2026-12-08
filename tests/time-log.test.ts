import { beforeEach, describe, expect, it } from "vitest";
import type { Session } from "../src/core/session";
import { parseLogFile, serializeLogFile, TimeLogStore } from "../src/core/time-log";
import { MemoryFs } from "./memory-fs";

const DIR = "Roadmaps/.time-log";

const session = (id: string, start: string, end: string, stepId = "step-1"): Session => ({
	id,
	stepId,
	start,
	end,
	source: "timer",
});

const nov = session("n1", "2026-11-30T22:00:00-03:00", "2026-12-01T00:30:00-03:00");
const dec1 = session("d1", "2026-12-08T10:00:00-03:00", "2026-12-08T11:00:00-03:00");
const dec2 = session("d2", "2026-12-08T08:00:00-03:00", "2026-12-08T09:00:00-03:00", "step-2");

describe("parseLogFile / serializeLogFile", () => {
	it("round-trips, sorted by start", () => {
		const raw = serializeLogFile([dec1, dec2]);
		expect(parseLogFile(raw).map((s) => s.id)).toEqual(["d2", "d1"]);
	});

	it("rejects invalid JSON with the file label", () => {
		expect(() => parseLogFile("{oops", "2026-12.json")).toThrow(/2026-12\.json: invalid JSON/);
	});

	it("rejects wrong shape and version", () => {
		expect(() => parseLogFile("[]")).toThrow(/expected/);
		expect(() => parseLogFile('{"version":2,"sessions":[]}')).toThrow(/unsupported version/);
	});

	it("points at the bad session", () => {
		const raw = JSON.stringify({ version: 1, sessions: [dec1, { ...dec2, source: "x" }] });
		expect(() => parseLogFile(raw)).toThrow(/session #1/);
	});
});

describe("TimeLogStore", () => {
	let fs: MemoryFs;
	let store: TimeLogStore;

	beforeEach(async () => {
		fs = new MemoryFs();
		store = new TimeLogStore(fs, DIR);
		await store.load();
	});

	it("starts empty when the folder does not exist", () => {
		expect(store.all()).toEqual([]);
	});

	it("requires load() before use", () => {
		expect(() => new TimeLogStore(fs, DIR).all()).toThrow(/load\(\)/);
	});

	it("files sessions by the local month they started in", async () => {
		await store.add(nov);
		await store.add(dec1);
		expect(fs.dirs.has(DIR)).toBe(true);
		expect(parseLogFile(fs.files.get(`${DIR}/2026-11.json`)!).map((s) => s.id)).toEqual(["n1"]);
		expect(parseLogFile(fs.files.get(`${DIR}/2026-12.json`)!).map((s) => s.id)).toEqual(["d1"]);
	});

	it("only rewrites the touched month", async () => {
		await store.add(nov);
		fs.writes = [];
		await store.add(dec1);
		expect(fs.writes).toEqual([`${DIR}/2026-12.json`]);
	});

	it("reloads what it wrote", async () => {
		await store.add(nov);
		await store.add(dec1);
		const fresh = new TimeLogStore(fs, DIR);
		await fresh.load();
		expect(fresh.all().map((s) => s.id).sort()).toEqual(["d1", "n1"]);
	});

	it("ignores non-month files in the folder", async () => {
		fs.files.set(`${DIR}/notes.md`, "hello");
		fs.files.set(`${DIR}/2026-12.json`, serializeLogFile([dec1]));
		await store.load();
		expect(store.all().map((s) => s.id)).toEqual(["d1"]);
	});

	it("refuses to load a corrupt month and does not touch it", async () => {
		fs.files.set(`${DIR}/2026-12.json`, "{corrupt");
		await expect(store.load()).rejects.toThrow(/2026-12\.json/);
		expect(fs.files.get(`${DIR}/2026-12.json`)).toBe("{corrupt");
	});

	it("rejects duplicate ids", async () => {
		await store.add(dec1);
		await expect(store.add(dec1)).rejects.toThrow(/already exists/);
	});

	it("lists a step's sessions in start order", async () => {
		await store.add(dec1);
		await store.add(nov);
		await store.add(dec2);
		expect(store.forStep("step-1").map((s) => s.id)).toEqual(["n1", "d1"]);
	});

	it("updates within the same month", async () => {
		await store.add(dec1);
		await store.update({ ...dec1, note: "fixed" });
		expect(store.get("d1")?.note).toBe("fixed");
		expect(parseLogFile(fs.files.get(`${DIR}/2026-12.json`)!)[0].note).toBe("fixed");
	});

	it("moves a session between month files when its start changes month", async () => {
		await store.add(dec1);
		await store.update({ ...dec1, start: "2026-11-30T10:00:00-03:00" });
		expect(parseLogFile(fs.files.get(`${DIR}/2026-12.json`)!)).toEqual([]);
		expect(parseLogFile(fs.files.get(`${DIR}/2026-11.json`)!).map((s) => s.id)).toEqual(["d1"]);
	});

	it("removes sessions", async () => {
		await store.add(dec1);
		await store.add(dec2);
		await store.remove("d1");
		expect(store.all().map((s) => s.id)).toEqual(["d2"]);
		expect(parseLogFile(fs.files.get(`${DIR}/2026-12.json`)!).map((s) => s.id)).toEqual(["d2"]);
	});

	it("errors on updating or removing unknown sessions", async () => {
		await expect(store.update(dec1)).rejects.toThrow(/not found/);
		await expect(store.remove("nope")).rejects.toThrow(/not found/);
	});

	it("rejects invalid sessions before writing", async () => {
		await expect(store.add({ ...dec1, end: "2026-12-08T09:00:00-03:00" })).rejects.toThrow();
		expect(fs.writes).toEqual([]);
	});
});
