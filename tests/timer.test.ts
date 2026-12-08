import { describe, expect, it } from "vitest";
import { elapsedSeconds, isRunning, pause, resume, start, stop, TimerState } from "../src/core/timer";

const at = (iso: string) => new Date(iso);
const T0 = at("2026-12-08T13:00:00Z");
const T1 = at("2026-12-08T13:30:00Z");
const T2 = at("2026-12-08T14:00:00Z");

const runningA = (): TimerState => start(null, "a", T0).state;

describe("start", () => {
	it("starts from idle without closing anything", () => {
		const t = start(null, "a", T0);
		expect(isRunning(t.state)).toBe(true);
		expect(t.state?.stepId).toBe("a");
		expect(Date.parse(t.state!.startedAt!)).toBe(T0.getTime());
		expect(t.closed).toBeUndefined();
	});

	it("is a no-op on the step already running", () => {
		const state = runningA();
		expect(start(state, "a", T1)).toEqual({ state });
	});

	it("closes the previous step when switching", () => {
		const t = start(runningA(), "b", T1);
		expect(t.state?.stepId).toBe("b");
		expect(t.closed).toMatchObject({ stepId: "a", source: "timer" });
		expect(Date.parse(t.closed!.end)).toBe(T1.getTime());
	});

	it("starts from paused without closing anything", () => {
		const paused = pause(runningA(), T1).state;
		const t = start(paused, "b", T2);
		expect(t.state?.stepId).toBe("b");
		expect(t.closed).toBeUndefined();
	});
});

describe("pause / resume", () => {
	it("pause closes the block and keeps the step", () => {
		const t = pause(runningA(), T1);
		expect(t.state).toEqual({ stepId: "a", startedAt: null });
		expect(t.closed).toMatchObject({ stepId: "a" });
		expect(Date.parse(t.closed!.start)).toBe(T0.getTime());
	});

	it("resume opens a fresh block", () => {
		const t = resume(pause(runningA(), T1).state, T2);
		expect(isRunning(t.state)).toBe(true);
		expect(Date.parse(t.state!.startedAt!)).toBe(T2.getTime());
		expect(t.closed).toBeUndefined();
	});

	it("pause on idle/paused and resume on idle/running are no-ops", () => {
		const paused = pause(runningA(), T1).state;
		expect(pause(null, T1)).toEqual({ state: null });
		expect(pause(paused, T2)).toEqual({ state: paused });
		expect(resume(null, T1)).toEqual({ state: null });
		const running = runningA();
		expect(resume(running, T1)).toEqual({ state: running });
	});
});

describe("stop", () => {
	it("closes with a trimmed note and clears the timer", () => {
		const t = stop(runningA(), T1, "  chapter 3 ");
		expect(t.state).toBeNull();
		expect(t.closed?.note).toBe("chapter 3");
	});

	it("omits blank notes", () => {
		expect(stop(runningA(), T1, "  ").closed).not.toHaveProperty("note");
	});

	it("from paused clears without a session", () => {
		expect(stop(pause(runningA(), T1).state, T2)).toEqual({ state: null });
	});

	it("can end at an earlier corrected time", () => {
		const t = stop(runningA(), at("2026-12-08T13:10:00Z"));
		expect(Date.parse(t.closed!.end) - T0.getTime()).toBe(600_000);
	});

	it("rejects an end before the start", () => {
		expect(() => stop(runningA(), at("2026-12-08T12:00:00Z"))).toThrow(/before its start/);
	});
});

describe("zero-length blocks", () => {
	it("are dropped", () => {
		expect(pause(runningA(), at("2026-12-08T13:00:00.500Z")).closed).toBeUndefined();
	});
});

describe("elapsedSeconds", () => {
	it("counts the running block", () => {
		expect(elapsedSeconds(runningA(), T1)).toBe(1800);
	});
	it("is zero when idle or paused", () => {
		expect(elapsedSeconds(null, T1)).toBe(0);
		expect(elapsedSeconds(pause(runningA(), T1).state, T2)).toBe(0);
	});
});
