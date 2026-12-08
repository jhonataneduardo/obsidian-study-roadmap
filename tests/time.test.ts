import { describe, expect, it } from "vitest";
import {
	formatDuration,
	formatElapsed,
	monthKey,
	parseDuration,
	secondsBetween,
	toLocalIso,
} from "../src/core/time";

describe("toLocalIso", () => {
	const instant = new Date("2026-12-08T13:00:00Z");

	it("formats with a negative offset (UTC-3)", () => {
		expect(toLocalIso(instant, 180)).toBe("2026-12-08T10:00:00-03:00");
	});

	it("formats with a positive, non-hour offset (UTC+5:30)", () => {
		expect(toLocalIso(instant, -330)).toBe("2026-12-08T18:30:00+05:30");
	});

	it("formats UTC as +00:00", () => {
		expect(toLocalIso(instant, 0)).toBe("2026-12-08T13:00:00+00:00");
	});

	it("rolls the local date back across midnight", () => {
		expect(toLocalIso(new Date("2026-12-01T01:00:00Z"), 180)).toBe("2026-11-30T22:00:00-03:00");
	});

	it("round-trips to the same instant", () => {
		expect(Date.parse(toLocalIso(instant, 180))).toBe(instant.getTime());
	});
});

describe("secondsBetween", () => {
	it("counts whole seconds", () => {
		expect(secondsBetween("2026-12-08T10:00:00-03:00", "2026-12-08T11:30:45-03:00")).toBe(5445);
	});

	it("handles sessions crossing midnight", () => {
		expect(secondsBetween("2026-12-08T23:30:00-03:00", "2026-12-09T00:45:00-03:00")).toBe(4500);
	});

	it("handles different offsets on each end", () => {
		expect(secondsBetween("2026-12-08T10:00:00-03:00", "2026-12-08T14:00:00+00:00")).toBe(3600);
	});

	it("throws when end is before start", () => {
		expect(() => secondsBetween("2026-12-08T11:00:00-03:00", "2026-12-08T10:00:00-03:00")).toThrow(/before start/);
	});

	it("throws on invalid timestamps", () => {
		expect(() => secondsBetween("nope", "2026-12-08T10:00:00-03:00")).toThrow(/Invalid timestamp/);
	});
});

describe("monthKey", () => {
	it("uses the local month of the timestamp, not UTC", () => {
		// 22:00 on Nov 30 in UTC-3 is already Dec 1 in UTC.
		expect(monthKey("2026-11-30T22:00:00-03:00")).toBe("2026-11");
	});

	it("rejects invalid timestamps", () => {
		expect(() => monthKey("2026-13-45")).toThrow();
	});
});

describe("formatDuration", () => {
	it.each([
		[0, "0m"],
		[59, "0m"],
		[60, "1m"],
		[3600, "1h"],
		[5400, "1h 30m"],
		[36000 + 300, "10h 5m"],
	])("hm: %i s → %s", (secs, expected) => {
		expect(formatDuration(secs, "hm")).toBe(expected);
	});

	it.each([
		[0, "0:00"],
		[5400, "1:30"],
		[36000 + 300, "10:05"],
	])("clock: %i s → %s", (secs, expected) => {
		expect(formatDuration(secs, "clock")).toBe(expected);
	});

	it("clamps negatives to zero", () => {
		expect(formatDuration(-10)).toBe("0m");
	});
});

describe("formatElapsed", () => {
	it.each([
		[0, "0:00"],
		[309, "5:09"],
		[3909, "1:05:09"],
	])("%i s → %s", (secs, expected) => {
		expect(formatElapsed(secs)).toBe(expected);
	});
});

describe("parseDuration", () => {
	it.each<[string | number, number]>([
		["10h", 36000],
		["90m", 5400],
		["90min", 5400],
		["1h30m", 5400],
		["1h 30m", 5400],
		["1.5h", 5400],
		["1:30", 5400],
		["2", 7200],
		[" 2H ", 7200],
		[2, 7200],
		[0.5, 1800],
	])("%s → %i s", (input, expected) => {
		expect(parseDuration(input)).toBe(expected);
	});

	it.each([["", null], ["abc", null], ["1:75", null], ["h", null], ["-2h", null]])("%s → null", (input) => {
		expect(parseDuration(input)).toBeNull();
	});

	it("returns null for missing values and negative numbers", () => {
		expect(parseDuration(undefined)).toBeNull();
		expect(parseDuration(null)).toBeNull();
		expect(parseDuration(-1)).toBeNull();
	});
});
