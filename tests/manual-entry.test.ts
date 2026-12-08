import { describe, expect, it } from "vitest";
import { buildEditedSession, buildManualSession, toDatetimeLocalValue } from "../src/core/manual-entry";
import type { Session } from "../src/core/session";
import { toLocalIso } from "../src/core/time";

const now = new Date(2026, 11, 8, 15, 0, 0); // local 2026-12-08 15:00
const today = toLocalIso(now).slice(0, 10);

describe("buildManualSession", () => {
	it("uses date + start time + duration", () => {
		const s = buildManualSession("a", "2026-12-07", "09:30", "1h30m", " ch. 2 ", now);
		expect(s).toMatchObject({ stepId: "a", source: "manual", note: "ch. 2" });
		if (typeof s === "string") throw new Error(s);
		expect(new Date(s.start)).toEqual(new Date(2026, 11, 7, 9, 30));
		expect(new Date(s.end)).toEqual(new Date(2026, 11, 7, 11, 0));
	});

	it("without a start time, ends now (today only)", () => {
		const s = buildManualSession("a", today, "", "45m", "", now);
		if (typeof s === "string") throw new Error(s);
		expect(new Date(s.end)).toEqual(now);
		expect(new Date(s.start)).toEqual(new Date(2026, 11, 8, 14, 15));
		expect(s).not.toHaveProperty("note");
	});

	it.each([
		["", today, "", "45m", /step/],
		["a", today, "", "", /duration/],
		["a", today, "", "0m", /duration/],
		["a", today, "", "soon", /duration/],
		["a", "", "", "45m", /date/],
		["a", "2026-12-07", "", "45m", /start time/],
		["a", today, "14:30", "1h", /future/],
	])("rejects step=%j date=%j time=%j duration=%j", (step, date, time, duration, error) => {
		expect(buildManualSession(step, date, time, duration, "", now)).toMatch(error);
	});

	it("tolerates up to a minute of clock slack", () => {
		expect(typeof buildManualSession("a", today, "14:00", "1h", "", new Date(2026, 11, 8, 14, 59, 30))).toBe("object");
	});
});


describe("buildEditedSession", () => {
	const original: Session = {
		id: "s1",
		stepId: "a",
		start: toLocalIso(new Date(2026, 11, 8, 10, 0, 7)),
		end: toLocalIso(new Date(2026, 11, 8, 11, 0, 42)),
		source: "timer",
		note: "old",
	};
	const startV = toDatetimeLocalValue(original.start);
	const endV = toDatetimeLocalValue(original.end);

	it("round-trips unchanged fields exactly (seconds and offset kept)", () => {
		const s = buildEditedSession(original, startV, endV, "old", now);
		expect(s).toEqual(original);
	});

	it("changes the end and the note, keeping id, step and source", () => {
		const s = buildEditedSession(original, startV, "2026-12-08T10:30", "  fixed ", now);
		if (typeof s === "string") throw new Error(s);
		expect(s).toMatchObject({ id: "s1", stepId: "a", source: "timer", start: original.start, note: "fixed" });
		expect(new Date(s.end)).toEqual(new Date(2026, 11, 8, 10, 30));
	});

	it("drops a cleared note", () => {
		expect(buildEditedSession(original, startV, endV, " ", now)).not.toHaveProperty("note");
	});

	it.each([
		["", endV, /start/],
		[startV, "nope", /end/],
		["2026-12-08T11:30", endV, /after the start/],
		[startV, startV, /after the start/],
		[startV, "2026-12-09T10:00", /future/],
	])("rejects start=%j end=%j", (s, e, error) => {
		expect(buildEditedSession(original, s, e, "", now)).toMatch(error);
	});
});
