import { App, FuzzySuggestModal, Modal, Setting, TFile } from "obsidian";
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
