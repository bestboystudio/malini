import type {
	BrowserBounds,
	BrowserPickArgs,
	BrowserResizeRequest,
	BrowserState,
	BrowserTabArgs,
	BrowserTabOpened,
	BrowserThreadOpened,
	BrowserThreadStarted,
} from '$contract/browser';
import {
	BROWSER_RESIZE_REQUESTED_CHANNEL,
	BROWSER_STATE_CHANGED_CHANNEL,
	BROWSER_TAB_CLOSED_CHANNEL,
	BROWSER_TAB_OPENED_CHANNEL,
	BROWSER_THREAD_OPENED_CHANNEL,
} from '$contract/events';
import { onPlatformEvent } from '$shared/port/events';
import { invoke } from '$shared/port/invoke';

class BrowserService {
	state(tab: BrowserTabArgs): Promise<BrowserState> {
		return invoke('browser.state', tab);
	}

	onStateChanged(listener: (state: BrowserState) => void): () => void {
		return onPlatformEvent(BROWSER_STATE_CHANGED_CHANNEL, listener);
	}

	onTabOpened(listener: (tab: BrowserTabOpened) => void): () => void {
		return onPlatformEvent(BROWSER_TAB_OPENED_CHANNEL, listener);
	}

	onTabClosed(listener: (tab: BrowserTabArgs) => void): () => void {
		return onPlatformEvent(BROWSER_TAB_CLOSED_CHANNEL, listener);
	}

	onThreadOpened(listener: (thread: BrowserThreadOpened) => void): () => void {
		return onPlatformEvent(BROWSER_THREAD_OPENED_CHANNEL, listener);
	}

	onResizeRequested(listener: (request: BrowserResizeRequest) => void): () => void {
		return onPlatformEvent(BROWSER_RESIZE_REQUESTED_CHANNEL, listener);
	}

	resized(requestId: string): Promise<void> {
		return invoke('browser.resized', { requestId });
	}

	show(tab: BrowserTabArgs, bounds: BrowserBounds): Promise<void> {
		return invoke('browser.show', { ...tab, bounds });
	}

	hide(tab: BrowserTabArgs): Promise<void> {
		return invoke('browser.hide', tab);
	}

	cover(tab: BrowserTabArgs, bounds: BrowserBounds): Promise<string | null> {
		return decoded(invoke('browser.cover', { ...tab, bounds }));
	}

	snapshot(tab: BrowserTabArgs): Promise<string | null> {
		return decoded(invoke('browser.snapshot', tab));
	}

	navigate(tab: BrowserTabArgs, url: string, profile: string): Promise<void> {
		return invoke('browser.navigate', { ...tab, url, profile });
	}

	goBack(tab: BrowserTabArgs): Promise<void> {
		return invoke('browser.go-back', tab);
	}

	goForward(tab: BrowserTabArgs): Promise<void> {
		return invoke('browser.go-forward', tab);
	}

	reload(tab: BrowserTabArgs): Promise<void> {
		return invoke('browser.reload', tab);
	}

	pickElement(args: BrowserPickArgs): Promise<BrowserThreadStarted | null> {
		return invoke('browser.pick-element', args);
	}

	cancelPick(tab: BrowserTabArgs): Promise<void> {
		return invoke('browser.cancel-pick', tab);
	}

	close(tab: BrowserTabArgs): Promise<void> {
		return invoke('browser.close', tab);
	}
}

async function decoded(snapshot: Promise<string | null>): Promise<string | null> {
	const source = await snapshot;
	if (source === null) return null;
	const image = new Image();
	image.src = source;
	await image.decode();
	return source;
}

export const browserService = new BrowserService();
