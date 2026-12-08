import { describe, expect, it } from "vitest";
import { buildManualSession } from "../src/core/manual-entry";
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
