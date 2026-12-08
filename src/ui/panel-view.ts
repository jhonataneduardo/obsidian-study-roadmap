import { ItemView, WorkspaceLeaf } from "obsidian";
import { mount, unmount } from "svelte";
import type { Readable } from "svelte/store";
import Panel from "./Panel.svelte";
import type { PanelActions, PanelState } from "./types";

export const PANEL_VIEW_TYPE = "study-roadmap-panel";

/** Sidebar view hosting the Svelte panel. */
export class PanelView extends ItemView {
	private component: Record<string, unknown> | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private readonly model: Readable<PanelState>,
		private readonly actions: PanelActions,
	) {
		super(leaf);
	}

	getViewType() {
		return PANEL_VIEW_TYPE;
	}

	getDisplayText() {
		return "Study Roadmap";
	}

	getIcon() {
		return "map";
	}

	async onOpen() {
		this.contentEl.empty();
		this.component = mount(Panel, { target: this.contentEl, props: { model: this.model, actions: this.actions } });
	}

	async onClose() {
		if (this.component) await unmount(this.component);
		this.component = null;
	}
}
