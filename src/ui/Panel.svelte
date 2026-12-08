<script lang="ts">
	import type { Readable } from "svelte/store";
	import { STATUSES, type Status } from "../core/step";
	import { formatDuration, formatElapsed } from "../core/time";
	import { icon } from "./icon";
	import type { PanelActions, PanelState } from "./types";

	let { model, actions }: { model: Readable<PanelState>; actions: PanelActions } = $props();

	let now = $state(Date.now());
	$effect(() => {
		const id = window.setInterval(() => (now = Date.now()), 1000);
		return () => window.clearInterval(id);
	});

	const STATUS_LABEL: Record<Status, string> = { todo: "To do", doing: "Doing", done: "Done", review: "Review" };
	const CANVAS_COLOR_VAR: Record<string, string> = {
		"1": "var(--color-red)",
		"2": "var(--color-orange)",
		"3": "var(--color-yellow)",
		"4": "var(--color-green)",
		"5": "var(--color-cyan)",
		"6": "var(--color-purple)",
	};
	const statusColor = (status: Status) => CANVAS_COLOR_VAR[$model.statusColors[status]] ?? "transparent";

	let timer = $derived($model.timer);
	let area = $derived($model.area);
	let elapsed = $derived(
		timer?.running && timer.startedAtMs !== null ? Math.max(0, Math.floor((now - timer.startedAtMs) / 1000)) : 0,
	);
	const fmt = (seconds: number) => formatDuration(seconds, $model.timeFormat);

	/** Live seconds for a step: stored total plus the running block, if it is this step. */
	const liveSeconds = (stepId: string, stored: number) => (timer?.stepId === stepId ? stored + elapsed : stored);

	let areaTotal = $derived(
		area ? area.totalSeconds + (timer && area.steps.some((s) => s.counted && s.id === timer.stepId) ? elapsed : 0) : 0,
	);
</script>

<div class="sr-panel">
	<section class="sr-timer" class:is-running={timer?.running} class:is-paused={timer && !timer.running}>
		{#if !$model.trackingAvailable}
			<p class="sr-muted">Time tracking is paused: the time log could not be read. See the notice for details.</p>
		{:else if timer}
			<div class="sr-timer-title" title={timer.title}>{timer.title}</div>
			<div class="sr-timer-clock">{timer.running ? formatElapsed(elapsed) : "Paused"}</div>
			<div class="sr-timer-buttons">
				<button onclick={() => actions.togglePause()} aria-label={timer.running ? "Pause" : "Resume"}>
					<span use:icon={timer.running ? "pause" : "play"}></span>
					{timer.running ? "Pause" : "Resume"}
				</button>
				<button onclick={() => actions.stop()} aria-label="Stop">
					<span use:icon={"square"}></span> Stop
				</button>
			</div>
		{:else}
			<p class="sr-muted">No timer running. Press <span use:icon={"play"} class="sr-inline-icon"></span> on a step to start.</p>
		{/if}
	</section>

	{#if area}
		<section class="sr-area">
			<header class="sr-area-header">
				<h4>{area.name}</h4>
				<span class="sr-area-total">{fmt(areaTotal)}</span>
				<button class="clickable-icon" onclick={() => actions.newStep()} aria-label="New step">
					<span use:icon={"plus"}></span>
				</button>
			</header>
			<div class="sr-progress" title="{Math.round(area.progress * 100)}% done">
				<div class="sr-progress-bar" style:width="{area.progress * 100}%"></div>
			</div>
			<div class="sr-muted sr-small">
				{area.doneCount}/{area.countedSteps} done · {Math.round(area.progress * 100)}%
				{#if area.removedSeconds > 0}
					· includes {fmt(area.removedSeconds)} from removed steps
				{/if}
			</div>

			{#if area.steps.length === 0}
				<p class="sr-muted">This canvas has no steps yet. Use + or drag notes onto it.</p>
			{:else}
				<ul class="sr-steps">
					{#each area.steps as step (step.id)}
						{@const active = timer?.stepId === step.id}
						{@const secs = liveSeconds(step.id, step.seconds)}
						<li
							class="sr-step sr-status-{step.status}"
							class:is-active={active}
							class:is-foreign={!step.counted}
							style:border-left-color={statusColor(step.status)}
						>
							<select
								class="sr-status dropdown"
								value={step.status}
								onchange={(e) => actions.setStatus(step.path, e.currentTarget.value as Status)}
								aria-label="Status"
							>
								{#each STATUSES as s (s)}
									<option value={s}>{STATUS_LABEL[s]}</option>
								{/each}
							</select>
							<button class="sr-step-title clickable-icon" onclick={() => actions.open(step.path)} title={step.counted ? step.title : `${step.title} (counted in another area)`}>
								{step.title}
							</button>
							<button
								class="sr-step-time clickable-icon"
								class:is-over={step.estimateSeconds !== null && secs > step.estimateSeconds}
								onclick={() => actions.showHistory(step.id, step.title)}
								title="Session history"
							>
								{fmt(secs)}{#if step.estimateSeconds !== null}<span class="sr-muted">&nbsp;/ {fmt(step.estimateSeconds)}</span>{/if}
							</button>
							{#if $model.trackingAvailable}
								<button
									class="clickable-icon sr-play"
									onclick={() => (active && timer?.running ? actions.togglePause() : actions.start(step.path))}
									aria-label={active && timer?.running ? "Pause" : "Start timer"}
								>
									<span use:icon={active && timer?.running ? "pause" : "play"}></span>
								</button>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}

			{#if $model.trackingAvailable}
				<button class="sr-log" onclick={() => actions.logTime(timer?.stepId ?? null)}>
					<span use:icon={"plus"}></span> Log time manually
				</button>
			{/if}
		</section>
	{:else}
		<div class="sr-empty">
			<p class="sr-muted">Open an area canvas (or one of its notes) to see its roadmap here.</p>
			<button onclick={() => actions.newArea()}><span use:icon={"folder-plus"}></span> New area</button>
		</div>
	{/if}
</div>

<style>
	.sr-panel {
		display: flex;
		flex-direction: column;
		gap: var(--size-4-4);
		padding: var(--size-4-2);
	}
	.sr-muted {
		color: var(--text-muted);
	}
	.sr-small {
		font-size: var(--font-ui-smaller);
	}
	.sr-inline-icon {
		display: inline-flex;
		vertical-align: middle;
		--icon-size: var(--icon-xs);
	}
	.sr-timer {
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-m);
		padding: var(--size-4-3);
		background: var(--background-secondary);
	}
	.sr-timer.is-running {
		border-color: var(--interactive-accent);
	}
	.sr-timer-title {
		font-weight: var(--font-semibold);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.sr-timer-clock {
		font-size: 2em;
		font-variant-numeric: tabular-nums;
		margin: var(--size-4-1) 0 var(--size-4-2);
	}
	.sr-timer.is-paused .sr-timer-clock {
		color: var(--text-muted);
	}
	.sr-timer-buttons {
		display: flex;
		gap: var(--size-4-2);
	}
	.sr-timer-buttons button,
	.sr-log {
		display: inline-flex;
		align-items: center;
		gap: var(--size-4-1);
	}
	.sr-area-header {
		display: flex;
		gap: var(--size-4-2);
		align-items: center;
	}
	.sr-area-header h4 {
		flex: 1;
	}
	.sr-area-header h4 {
		margin: 0;
	}
	.sr-area-total {
		font-variant-numeric: tabular-nums;
		font-weight: var(--font-semibold);
	}
	.sr-progress {
		height: 6px;
		border-radius: 3px;
		background: var(--background-modifier-border);
		margin: var(--size-4-2) 0 var(--size-4-1);
		overflow: hidden;
	}
	.sr-progress-bar {
		height: 100%;
		background: var(--color-green);
	}
	.sr-steps {
		list-style: none;
		padding: 0;
		margin: var(--size-4-3) 0;
	}
	.sr-step {
		display: grid;
		grid-template-columns: auto 1fr auto auto;
		align-items: center;
		gap: var(--size-4-2);
		padding: var(--size-4-1) var(--size-4-1) var(--size-4-1) var(--size-4-2);
		border-left: 3px solid transparent;
		border-radius: var(--radius-s);
	}
	.sr-step.is-active {
		background: var(--background-modifier-hover);
	}
	.sr-step.is-foreign {
		opacity: 0.6;
	}
	.sr-status {
		font-size: var(--font-ui-smaller);
		padding-block: 0;
		height: auto;
	}
	.sr-step-title {
		justify-content: flex-start;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text-normal);
		min-width: 0;
	}
	.sr-status-done .sr-step-title {
		color: var(--text-muted);
	}
	.sr-step-time {
		font-size: var(--font-ui-smaller);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.sr-step-time.is-over {
		color: var(--text-error);
	}
	.sr-empty {
		padding: var(--size-4-2);
	}
	.sr-empty button {
		display: inline-flex;
		align-items: center;
		gap: var(--size-4-1);
	}
</style>
