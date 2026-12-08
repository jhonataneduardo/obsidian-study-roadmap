import { describe, expect, it } from "vitest";
import { assertValidSession, createSession, isLongRunning, sessionMonth, sessionSeconds } from "../src/core/session";

const base = {
	stepId: "step-1",
	start: "2026-12-08T10:00:00-03:00",
	end: "2026-12-08T11:00:00-03:00",
	source: "timer" as const,
};

describe("createSession", () => {
	it("assigns a UUID id", () => {
		expect(createSession(base).id).toMatch(/^[0-9a-f-]{36}$/);
	});

	it("drops blank notes", () => {
		expect(createSession({ ...base, note: "   " })).not.toHaveProperty("note");
	});

	it("keeps real notes", () => {
		expect(createSession({ ...base, note: "chapter 3" }).note).toBe("chapter 3");
	});

	it("rejects end before start", () => {
		expect(() => createSession({ ...base, end: "2026-12-08T09:00:00-03:00" })).toThrow();
	});
});

describe("assertValidSession", () => {
	const valid = { id: "a", ...base };

	it("accepts a valid session", () => {
		expect(() => assertValidSession(valid)).not.toThrow();
	});

	it.each([
		["missing stepId", { ...valid, stepId: undefined }],
		["empty id", { ...valid, id: "" }],
		["bad source", { ...valid, source: "pomodoro" }],
		["bad start", { ...valid, start: "yesterday" }],
		["numeric note", { ...valid, note: 3 }],
	])("rejects %s", (_label, value) => {
		expect(() => assertValidSession(value)).toThrow();
	});

	it("rejects non-objects", () => {
		expect(() => assertValidSession(null)).toThrow();
	});
});

describe("sessionSeconds / sessionMonth", () => {
	it("computes duration and month of a midnight-crossing session by its start", () => {
		const s = { start: "2026-11-30T23:00:00-03:00", end: "2026-12-01T01:00:00-03:00" };
		expect(sessionSeconds(s)).toBe(7200);
		expect(sessionMonth(s)).toBe("2026-11");
	});
});

describe("isLongRunning", () => {
	const start = "2026-12-08T10:00:00-03:00";
	it("is false under the threshold", () => {
		expect(isLongRunning(start, new Date("2026-12-08T15:59:00Z"), 3 * 3600)).toBe(false);
	});
	it("is true past the threshold", () => {
		expect(isLongRunning(start, new Date("2026-12-08T16:01:00Z"), 3 * 3600)).toBe(true);
	});
});
