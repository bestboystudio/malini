import { ipcRenderer } from 'electron';
import {
	MINIMAP_PAN_CHANNEL,
	MINIMAP_WHEEL_CHANNEL,
	PAGE_VIEWPORT_CHANNEL,
	minimapPoint,
	type MinimapPoint,
	type PageViewport,
} from '../../contract/minimap';

const SETTLED_MS = 400;
const PAN_PASSES = 2;

export function followViewport(viewport: VisualViewport): void {
	let sentZoomed = false;
	let frame = 0;
	let settling = 0;
	const send = (): void => {
		frame = 0;
		sentZoomed = viewport.scale > 1;
		const layout = document.scrollingElement ?? document.documentElement;
		const metrics: PageViewport = {
			scale: viewport.scale,
			x: viewport.pageLeft,
			y: viewport.pageTop,
			width: viewport.width,
			height: viewport.height,
			layoutX: window.scrollX,
			layoutY: window.scrollY,
			layoutWidth: layout.clientWidth,
			layoutHeight: layout.clientHeight,
		};
		ipcRenderer.send(PAGE_VIEWPORT_CHANNEL, metrics);
	};
	const changed = (): void => {
		window.clearTimeout(settling);
		if (viewport.scale > 1 || sentZoomed) {
			if (frame === 0) frame = requestAnimationFrame(send);
		} else {
			settling = window.setTimeout(send, SETTLED_MS);
		}
	};
	viewport.addEventListener('resize', changed);
	viewport.addEventListener('scroll', changed);
	window.addEventListener('scroll', changed, { passive: true });
	window.addEventListener('load', changed);

	const reveal = ({ x, y }: MinimapPoint): void => {
		const probe = document.createElement('div');
		probe.style.cssText = `position:absolute;left:${String(x)}px;top:${String(y)}px;width:${String(viewport.width)}px;height:${String(viewport.height)}px;margin:0;scroll-margin:0;visibility:hidden;pointer-events:none`;
		document.documentElement.append(probe);
		probe.scrollIntoView({ block: 'start', inline: 'start', behavior: 'instant' });
		probe.remove();
	};
	const panTo = (target: MinimapPoint): void => {
		let aim = target;
		for (let pass = 0; pass < PAN_PASSES; pass += 1) {
			reveal(aim);
			const missX = target.x - viewport.pageLeft;
			const missY = target.y - viewport.pageTop;
			if (Math.abs(missX) < 1 && Math.abs(missY) < 1) return;
			aim = { x: aim.x + missX, y: aim.y + missY };
		}
	};
	ipcRenderer.on(MINIMAP_PAN_CHANNEL, (_event, value: unknown) => {
		const target = minimapPoint(value);
		if (target) panTo(target);
	});
	ipcRenderer.on(MINIMAP_WHEEL_CHANNEL, (_event, value: unknown) => {
		const delta = minimapPoint(value);
		if (!delta) return;
		panTo({
			x: viewport.pageLeft + delta.x / viewport.scale,
			y: viewport.pageTop + delta.y / viewport.scale,
		});
	});
}
