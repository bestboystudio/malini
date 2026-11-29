export { claimFocus, focusFromUser, focusIsUnclaimed } from '$hyper-ui/overlay';

const OPEN_OVERLAY = '[data-dropdown-portal]:not([inert]), [aria-modal="true"]';

export function overlayIsOpen(): boolean {
	return document.querySelector(OPEN_OVERLAY) !== null;
}

export function inOpenOverlay(element: Element): boolean {
	return element.closest(OPEN_OVERLAY) !== null;
}
