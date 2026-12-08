import { App, FuzzySuggestModal, Modal, Setting, TFile } from "obsidian";
import { buildManualSession } from "../core/manual-entry";
import type { NewSession } from "../core/session";
import { formatDuration, toLocalIso } from "../core/time";

/** Asks for an optional note when stopping the timer. Esc cancels (timer keeps running). */
export class StopTimerModal extends Modal {
	private note = "";

	constructor(
		app: App,
		private readonly stepTitle: string,
		private readonly onStop: (note: string) => void,
	) {
		super(app);
	}

	onOpen() {
		this.setTitle(`Stop timer: ${this.stepTitle}`);
		new Setting(this.contentEl).setName("What did you do?").addText((text) => {
			text.setPlaceholder("Optional note").onChange((v) => (this.note = v));
			text.inputEl.addEventListener("keydown", (e) => {
				if (e.key === "Enter") {
					e.preventDefault();
					this.submit();
				}
			});
			window.setTimeout(() => text.inputEl.focus(), 0);
		});
		new Setting(this.contentEl).addButton((b) => b.setButtonText("Stop").setCta().onClick(() => this.submit()));
	}

	private submit() {
		this.close();
		this.onStop(this.note);
	}

	onClose() {
		this.contentEl.empty();
	}
}

export type LongSessionChoice = { action: "keep" } | { action: "stop"; end: Date };

/** Warns that the timer has been running a long time, and lets the user fix the end time. */
export class LongSessionModal extends Modal {
	private endValue: string;
	private errorEl!: HTMLElement;

	constructor(
		app: App,
		private readonly stepTitle: string,
		private readonly startedAt: Date,
		private readonly onChoose: (choice: LongSessionChoice) => void,
	) {
		super(app);
		this.endValue = toDatetimeLocal(new Date());
	}

	onOpen() {
		const running = (Date.now() - this.startedAt.getTime()) / 1000;
		this.setTitle("Still studying?");
		this.contentEl.createEl("p", {
			text: `The timer on "${this.stepTitle}" has been running for ${formatDuration(running)}, since ${this.startedAt.toLocaleString()}.`,
		});

		new Setting(this.contentEl)
			.setName("Actually stopped at")
			.setDesc("If you forgot the timer, set when you really stopped.")
			.addText((text) => {
				text.inputEl.type = "datetime-local";
				text.setValue(this.endValue).onChange((v) => (this.endValue = v));
			});
		this.errorEl = this.contentEl.createEl("p", { cls: "mod-warning" });

		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Keep running").onClick(() => this.choose({ action: "keep" })))
			.addButton((b) => b.setButtonText("Stop now").onClick(() => this.choose({ action: "stop", end: new Date() })))
			.addButton((b) =>
				b
					.setButtonText("Stop at that time")
					.setCta()
					.onClick(() => {
						const end = new Date(this.endValue);
						if (Number.isNaN(end.getTime())) return this.errorEl.setText("Enter a valid date and time.");
						if (end < this.startedAt) return this.errorEl.setText("That is before the timer started.");
						if (end > new Date()) return this.errorEl.setText("That is in the future.");
						this.choose({ action: "stop", end });
					}),
			);
	}

	private choose(choice: LongSessionChoice) {
		this.close();
		this.onChoose(choice);
	}

	onClose() {
		this.contentEl.empty();
	}
}

/** "YYYY-MM-DDTHH:MM" in local time, the value format of <input type="datetime-local">. */
function toDatetimeLocal(date: Date): string {
	return toLocalIso(date).slice(0, 16);
}

export interface StepChoice {
	file: TFile;
	area: string | null;
}

/** Fuzzy picker of step notes, used to start the timer from a canvas or anywhere else. */
export class StepPickerModal extends FuzzySuggestModal<StepChoice> {
	constructor(
		app: App,
		private readonly choices: StepChoice[],
		private readonly onPick: (file: TFile) => void,
		placeholder: string,
	) {
		super(app);
		this.setPlaceholder(placeholder);
	}

	getItems(): StepChoice[] {
		return this.choices;
	}

	getItemText(item: StepChoice): string {
		const area = item.area ? item.area.slice(item.area.lastIndexOf("/") + 1) : null;
		return area ? `${item.file.basename} (${area})` : item.file.basename;
	}

	onChooseItem(item: StepChoice): void {
		this.onPick(item.file);
	}
}

export interface ManualStepOption {
	id: string;
	title: string;
}

/**
 * Logs time studied without the timer: step, date, optional start time, duration, note.
 * With no start time the session is taken to have ended just now (today only).
 */
export class ManualEntryModal extends Modal {
	private stepId: string;
	private date = toLocalIso(new Date()).slice(0, 10);
	private time = "";
	private duration = "";
	private note = "";
	private errorEl!: HTMLElement;

	constructor(
		app: App,
		private readonly options: ManualStepOption[],
		preselected: string | null,
		private readonly onSave: (session: NewSession) => Promise<boolean>,
	) {
		super(app);
		this.stepId = preselected && options.some((o) => o.id === preselected) ? preselected : (options[0]?.id ?? "");
	}

	onOpen() {
		this.setTitle("Log study time");
		const { contentEl } = this;

		new Setting(contentEl).setName("Step").addDropdown((dd) => {
			for (const o of this.options) dd.addOption(o.id, o.title);
			dd.setValue(this.stepId).onChange((v) => (this.stepId = v));
		});
		new Setting(contentEl).setName("Date").addText((t) => {
			t.inputEl.type = "date";
			t.setValue(this.date).onChange((v) => (this.date = v));
		});
		new Setting(contentEl)
			.setName("Start time")
			.setDesc("Leave empty if you just finished.")
			.addText((t) => {
				t.inputEl.type = "time";
				t.onChange((v) => (this.time = v));
			});
		new Setting(contentEl)
			.setName("Duration")
			.setDesc("e.g. 45m, 1h30m, 1.5h, 1:30")
			.addText((t) => {
				t.setPlaceholder("45m").onChange((v) => (this.duration = v));
				window.setTimeout(() => t.inputEl.focus(), 0);
			});
		new Setting(contentEl).setName("Note").addText((t) => t.setPlaceholder("Optional").onChange((v) => (this.note = v)));

		this.errorEl = contentEl.createEl("p", { cls: "mod-warning" });
		new Setting(contentEl).addButton((b) => b.setButtonText("Save").setCta().onClick(() => void this.submit()));
		contentEl.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && !(e.target instanceof HTMLSelectElement)) {
				e.preventDefault();
				void this.submit();
			}
		});
	}

	private async submit() {
		const result = buildManualSession(this.stepId, this.date, this.time, this.duration, this.note, new Date());
		if (typeof result === "string") {
			this.errorEl.setText(result);
			return;
		}
		if (await this.onSave(result)) this.close();
	}

	onClose() {
		this.contentEl.empty();
	}
}

/** Asks for a name, validating as the user types. Enter submits. */
export class NamePromptModal extends Modal {
	private value = "";
	private errorEl!: HTMLElement;

	constructor(
		app: App,
		private readonly title: string,
		private readonly placeholder: string,
		private readonly validate: (name: string) => string | null,
		private readonly onSubmit: (name: string) => Promise<void>,
	) {
		super(app);
	}

	onOpen() {
		this.setTitle(this.title);
		new Setting(this.contentEl).setName("Name").addText((t) => {
			t.setPlaceholder(this.placeholder).onChange((v) => {
				this.value = v;
				this.errorEl.setText("");
			});
			t.inputEl.addEventListener("keydown", (e) => {
				if (e.key === "Enter") {
					e.preventDefault();
					void this.submit();
				}
			});
			window.setTimeout(() => t.inputEl.focus(), 0);
		});
		this.errorEl = this.contentEl.createEl("p", { cls: "mod-warning" });
		new Setting(this.contentEl).addButton((b) => b.setButtonText("Create").setCta().onClick(() => void this.submit()));
	}

	private async submit() {
		const error = this.validate(this.value);
		if (error) return this.errorEl.setText(error);
		try {
			await this.onSubmit(this.value.trim());
			this.close();
		} catch (e) {
			this.errorEl.setText((e as Error).message);
		}
	}

	onClose() {
		this.contentEl.empty();
	}
}

export interface OverlapRow {
	title: string;
	start: string;
	end: string;
}

/** Lists the sessions a new/edited session overlaps. Resolves true to save anyway. */
export function confirmOverlap(app: App, overlaps: OverlapRow[]): Promise<boolean> {
	return new Promise((resolve) => {
		let decided = false;
		const modal = new (class extends Modal {
			onOpen() {
				this.setTitle("This overlaps other sessions");
				this.contentEl.createEl("p", {
					text: "The same time is already logged here, so it would be counted twice:",
				});
				const list = this.contentEl.createEl("ul");
				for (const o of overlaps) {
					list.createEl("li", { text: `${o.title}: ${formatRange(o.start, o.end)}` });
				}
				new Setting(this.contentEl)
					.addButton((b) => b.setButtonText("Go back").onClick(() => this.decide(false)))
					.addButton((b) => b.setButtonText("Save anyway").setWarning().onClick(() => this.decide(true)));
			}
			decide(value: boolean) {
				decided = true;
				resolve(value);
				this.close();
			}
			onClose() {
				this.contentEl.empty();
				if (!decided) resolve(false);
			}
		})(app);
		modal.open();
	});
}

function formatRange(startIso: string, endIso: string): string {
	const start = new Date(startIso);
	const end = new Date(endIso);
	const time: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
	const sameDay = start.toDateString() === end.toDateString();
	return `${start.toLocaleDateString()} ${start.toLocaleTimeString([], time)} – ${
		sameDay ? "" : end.toLocaleDateString() + " "
	}${end.toLocaleTimeString([], time)}`;
}
