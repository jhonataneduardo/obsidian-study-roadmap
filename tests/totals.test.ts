import { describe, expect, it } from "vitest";
import type { Session } from "../src/core/session";
import { areaTotals, progress, totalForStep, totalsByStep } from "../src/core/totals";

const s = (id: string, stepId: string, start: string, end: string): Session => ({
	id,
	stepId,
	start,
	end,
	source: "timer",
});

const sessions = [
	s("1", "a", "2026-12-08T10:00:00-03:00", "2026-12-08T11:00:00-03:00"), // 3600
	s("2", "a", "2026-12-08T14:00:00-03:00", "2026-12-08T14:30:00-03:00"), // 1800
	s("3", "b", "2026-12-08T15:00:00-03:00", "2026-12-08T15:15:00-03:00"), // 900
	s("4", "gone", "2026-12-07T10:00:00-03:00", "2026-12-07T10:10:00-03:00"), // 600
	s("5", "other-area", "2026-12-07T10:00:00-03:00", "2026-12-07T12:00:00-03:00"), // 7200
];

describe("totalsByStep / totalForStep", () => {
	it("sums per step", () => {
		const totals = totalsByStep(sessions);
		expect(totals.get("a")).toBe(5400);
		expect(totals.get("b")).toBe(900);
		expect(totalForStep(sessions, "a")).toBe(5400);
	});

	it("is zero for unknown steps", () => {
		expect(totalForStep(sessions, "nope")).toBe(0);
	});
});

describe("areaTotals", () => {
	it("counts only the area's steps plus its removed steps", () => {
		const t = areaTotals(sessions, ["a", "b", "c"], ["gone"]);
		expect(t.perStep.get("a")).toBe(5400);
		expect(t.perStep.get("b")).toBe(900);
		expect(t.perStep.get("c")).toBe(0);
		expect(t.removed).toBe(600);
		expect(t.total).toBe(6900);
	});

	it("ignores removed steps not attributed to the area", () => {
		expect(areaTotals(sessions, ["a"]).total).toBe(5400);
	});
});

describe("progress", () => {
	it("is the fraction of done steps", () => {
		expect(progress(["done", "doing", "todo", "done"])).toBe(0.5);
	});
	it("is zero for an empty area", () => {
		expect(progress([])).toBe(0);
	});
});
