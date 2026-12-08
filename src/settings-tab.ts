import { App, normalizePath, PluginSettingTab, Setting } from "obsidian";
import { STATUSES, validateRootFolder, type Status } from "./core/step";
import type { TimeFormat } from "./core/time";
import type StudyRoadmapPlugin from "./main";
import type { CanvasColor } from "./settings";

const COLORS: { value: CanvasColor; label: string; cssVar: string }[] = [
	{ value: "", label: "None", cssVar: "transparent" },
	{ value: "1", label: "Red", cssVar: "var(--color-red)" },
	{ value: "2", label: "Orange", cssVar: "var(--color-orange)" },
	{ value: "3", label: "Yellow", cssVar: "var(--color-yellow)" },
	{ value: "4", label: "Green", cssVar: "var(--color-green)" },
	{ value: "5", label: "Cyan", cssVar: "var(--color-cyan)" },
	{ value: "6", label: "Purple", cssVar: "var(--color-purple)" },
];

const STATUS_LABEL: Record<Status, string> = { todo: "To do", doing: "Doing", done: "Done", review: "Review" };

export class StudyRoadmapSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: StudyRoadmapPlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		const settings = this.plugin.settings;

		// Roadmaps folder: applied with a button, since it reloads all data.
		let pending = settings.rootFolder;
		const rootSetting = new Setting(containerEl)
			.setName("Roadmaps folder")
			.setDesc(
				"Each area is a folder inside it, with its canvas. Changing this only looks in the new folder: existing areas and the .time-log folder are not moved. To keep them, rename the folder in Obsidian instead.",
			)
			.addText((t) => t.setValue(settings.rootFolder).onChange((v) => (pending = v)))
			.addButton((b) =>
				b.setButtonText("Apply").onClick(async () => {
					const error = validateRootFolder(pending);
					rootError.setText(error ?? "");
					if (error) return;
					const next = normalizePath(pending.trim());
					if (next === settings.rootFolder) return;
					await this.plugin.changeRootFolder(next);
					this.display();
				}),
			);
		const rootError = rootSetting.descEl.createDiv({ cls: "mod-warning" });

		new Setting(containerEl).setName("Status colors").setHeading();
		for (const status of STATUSES) {
			const setting = new Setting(containerEl).setName(STATUS_LABEL[status]);
			const swatch = setting.controlEl.createSpan({ cls: "sr-swatch" });
			const paint = (value: CanvasColor) => {
				const color = COLORS.find((c) => c.value === value)!;
				swatch.style.background = color.cssVar;
				swatch.toggleClass("is-none", value === "");
			};
			paint(settings.statusColors[status]);
			setting.addDropdown((dd) => {
				for (const c of COLORS) dd.addOption(c.value, c.label);
				dd.setValue(settings.statusColors[status]).onChange(async (v) => {
					settings.statusColors[status] = v as CanvasColor;
					paint(v as CanvasColor);
					await this.plugin.saveSettings({ recolor: true });
				});
			});
		}

		new Setting(containerEl).setName("Timer").setHeading();
		new Setting(containerEl)
			.setName("Long session warning")
			.setDesc("Hours a timer can run before asking whether you forgot it. 0 turns the warning off.")
			.addText((t) => {
				t.inputEl.type = "number";
				t.inputEl.min = "0";
				t.inputEl.step = "0.5";
				t.setValue(String(settings.longSessionHours)).onChange(async (v) => {
					const hours = Number(v);
					if (!Number.isFinite(hours) || hours < 0) return;
					settings.longSessionHours = hours;
					await this.plugin.saveSettings();
				});
			});

		new Setting(containerEl)
			.setName("Time format")
			.addDropdown((dd) =>
				dd
					.addOption("hm", "1h 30m")
					.addOption("clock", "1:30")
					.setValue(settings.timeFormat)
					.onChange(async (v) => {
						settings.timeFormat = v as TimeFormat;
						await this.plugin.saveSettings();
					}),
			);
	}
}
