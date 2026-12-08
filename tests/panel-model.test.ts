import { describe, expect, it } from "vitest";
import { buildAreaModel, StepInput } from "../src/core/panel-model";
import type { Session } from "../src/core/session";

const AREA = { path: "Roadmaps/Backend", canvasPath: "Roadmaps/Backend/Backend.canvas" };

const step = (id: string, over: Partial<StepInput> = {}): StepInput => ({
	id,
	title: id.toUpperCase(),
	path: `Roadmaps/Backend/${id}.md`,
	status: "todo",
	estimate: undefined,
	area: AREA.path,
	...over,
});

const session = (stepId: string, minutes: number): Session => ({
	id: `${stepId}-${minutes}`,
	stepId,
	start: "2026-12-08T10:00:00-03:00",
	end: new Date(Date.parse("2026-12-08T10:00:00-03:00") + minutes * 60_000).toISOString(),
	source: "timer",
});

describe("buildAreaModel", () => {
	const steps = [
		step("a", { status: "done", estimate: "2h" }),
		step("b", { status: "doing", estimate: 1.5 }),
		step("c", { estimate: "soon" }),
		step("x", { area: "Roadmaps/Math", status: "done" }),
	];
	const sessions = [session("a", 60), session("a", 30), session("b", 15), session("x", 120), session("gone", 10)];
	const model = buildAreaModel(AREA, steps, sessions, ["gone"]);

	it("names the area after its folder", () => {
		expect(model.name).toBe("Backend");
	});

	it("keeps canvas order and per-step totals", () => {
		expect(model.steps.map((s) => [s.id, s.seconds])).toEqual([
			["a", 5400],
			["b", 900],
			["c", 0],
			["x", 7200],
		]);
	});

	it("parses estimates, null when unparseable or missing", () => {
		expect(model.steps.map((s) => s.estimateSeconds)).toEqual([7200, 5400, null, null]);
	});

	it("lists other-area steps without counting them", () => {
		expect(model.steps.find((s) => s.id === "x")?.counted).toBe(false);
		expect(model.totalSeconds).toBe(5400 + 900 + 600);
		expect(model.removedSeconds).toBe(600);
	});

	it("computes progress over counted steps only", () => {
		expect(model.doneCount).toBe(1);
		expect(model.countedSteps).toBe(3);
		expect(model.progress).toBeCloseTo(1 / 3);
	});

	it("handles an empty canvas", () => {
		const empty = buildAreaModel(AREA, [], [], []);
		expect(empty).toMatchObject({ steps: [], totalSeconds: 0, progress: 0, countedSteps: 0 });
	});
});
