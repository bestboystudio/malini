export type ChangeMark = Readonly<{ change: 'addition' | 'deletion'; top: number; bottom: number }>;

const MIN_GAP = 1;
const MIN_THUMB = 16;

let maps = 0;

export class ChangeMap {
	readonly element: HTMLElement;
	readonly #marks: HTMLElement;
	readonly #thumb: HTMLElement;
	#scroller: HTMLElement | null = null;

	constructor(label: string) {
		this.element = document.createElement('div');
		this.element.className = 'repository-file-tab__map';
		this.element.hidden = true;
		this.element.setAttribute('role', 'scrollbar');
		this.element.setAttribute('aria-label', label);
		this.element.setAttribute('aria-orientation', 'vertical');
		this.element.setAttribute('aria-valuemin', '0');
		this.element.setAttribute('aria-valuemax', '100');
		this.#thumb = document.createElement('div');
		this.#thumb.className = 'repository-file-tab__map-thumb';
		this.#marks = document.createElement('div');
		this.#marks.className = 'repository-file-tab__map-marks';
		this.element.append(this.#thumb, this.#marks);
		this.element.addEventListener('pointerdown', (event) => this.#press(event));
		this.element.addEventListener('wheel', (event) => this.#wheel(event), { passive: false });
	}

	show(scroller: HTMLElement | null, marks: readonly ChangeMark[]): void {
		this.#scroller = scroller;
		const height = scroller?.scrollHeight ?? 0;
		const shown = scroller !== null && marks.length > 0 && height > scroller.clientHeight + 1;
		this.element.hidden = !shown;
		if (!shown) {
			this.#marks.replaceChildren();
			return;
		}
		scroller.id ||= `repository-file-tab-scroller-${String((maps += 1))}`;
		this.element.setAttribute('aria-controls', scroller.id);
		this.#marks.replaceChildren(
			...joined(marks, height / Math.max(1, this.element.clientHeight)).map(
				({ change, top, bottom }) => {
					const mark = document.createElement('div');
					mark.className = 'repository-file-tab__map-mark';
					mark.dataset.change = change;
					mark.style.top = percent(top / height);
					mark.style.height = percent((bottom - top) / height);
					return mark;
				},
			),
		);
		this.scrolled();
	}

	scrolled(): void {
		const scroller = this.#scroller;
		if (!scroller || this.element.hidden) return;
		const { top, height } = thumbOf(scroller, this.element.clientHeight);
		this.#thumb.style.top = `${String(top)}px`;
		this.#thumb.style.height = `${String(height)}px`;
		const { scrollTop, scrollHeight, clientHeight } = scroller;
		const progress = scrollTop / Math.max(1, scrollHeight - clientHeight);
		this.element.setAttribute('aria-valuenow', String(Math.round(Math.min(1, progress) * 100)));
	}

	#press(event: PointerEvent): void {
		const scroller = this.#scroller;
		if (!scroller || event.button !== 0) return;
		event.preventDefault();
		const box = this.element.getBoundingClientRect();
		const thumb = thumbOf(scroller, box.height);
		const at = event.clientY - box.top;
		if (at < thumb.top || at > thumb.top + thumb.height) {
			scroller.scrollTop = (at / box.height) * scroller.scrollHeight - scroller.clientHeight / 2;
		}
		const startY = event.clientY;
		const startTop = scroller.scrollTop;
		const travel = Math.max(1, box.height - thumb.height);
		const range = scroller.scrollHeight - scroller.clientHeight;
		const follow = (y: number): void => {
			scroller.scrollTop = startTop + ((y - startY) / travel) * range;
		};
		this.element.setPointerCapture(event.pointerId);
		this.element.toggleAttribute('data-dragging', true);
		const move = (next: PointerEvent): void => follow(next.clientY);
		this.element.addEventListener('pointermove', move);
		this.element.addEventListener(
			'lostpointercapture',
			() => {
				this.element.removeEventListener('pointermove', move);
				this.element.toggleAttribute('data-dragging', false);
			},
			{ once: true },
		);
	}

	#wheel(event: WheelEvent): void {
		if (!this.#scroller) return;
		event.preventDefault();
		this.#scroller.scrollBy({ top: event.deltaY, left: event.deltaX });
	}
}

function thumbOf(
	{ scrollTop, scrollHeight, clientHeight }: HTMLElement,
	track: number,
): Readonly<{ top: number; height: number }> {
	const height = Math.min(track, Math.max(MIN_THUMB, (clientHeight / scrollHeight) * track));
	const progress = scrollTop / Math.max(1, scrollHeight - clientHeight);
	return { top: Math.min(1, progress) * (track - height), height };
}

function joined(marks: readonly ChangeMark[], pixel: number): ChangeMark[] {
	const sorted = [...marks].sort((left, right) => left.top - right.top);
	const joinedMarks: ChangeMark[] = [];
	for (const mark of sorted) {
		const last = joinedMarks.at(-1);
		if (last?.change === mark.change && mark.top - last.bottom < MIN_GAP * pixel) {
			joinedMarks[joinedMarks.length - 1] = { ...last, bottom: Math.max(last.bottom, mark.bottom) };
		} else joinedMarks.push(mark);
	}
	return joinedMarks;
}

function percent(fraction: number): string {
	return `${String(fraction * 100)}%`;
}
