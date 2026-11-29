import { existsSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { worktreePageUrl } from '$contract/browser';
import { pageStills } from './page-stills';

const shots = vi.hoisted(() => {
	const stages: Array<{ options: object; holds: object[]; destroyed: boolean }> = [];
	const views: Array<{ options: object; webContents: { closed: boolean } }> = [];
	return { stages, views, loads: true };
});

vi.mock('electron', () => {
	const image = {
		isEmpty: () => false,
		resize: () => ({ toJPEG: () => Buffer.from('still') }),
	};
	class BaseWindow {
		holds: object[] = [];
		destroyed = false;
		contentView = { addChildView: (view: object) => this.holds.push(view) };
		constructor(readonly options: object) {
			shots.stages.push(this);
		}
		destroy() {
			this.destroyed = true;
		}
	}
	class WebContentsView {
		webContents = {
			closed: false,
			setAudioMuted: () => undefined,
			setWindowOpenHandler: () => undefined,
			on: () => undefined,
			loadURL: async () => {
				if (!shots.loads) throw new Error('ERR_FAILED');
			},
			executeJavaScriptInIsolatedWorld: async () => undefined,
			isDestroyed: () => false,
			capturePage: async () => image,
			close() {
				this.closed = true;
			},
		};
		setBounds = () => undefined;
		constructor(readonly options: object) {
			shots.views.push(this);
		}
	}
	return { BaseWindow, WebContentsView, nativeTheme: { shouldUseDarkColors: true } };
});

const roots: string[] = [];

afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
	shots.stages.length = 0;
	shots.views.length = 0;
	shots.loads = true;
});

function aPage(): { root: string; page: string } {
	const root = mkdtempSync(join(tmpdir(), 'malini-page-stills-'));
	roots.push(root);
	const page = join(root, 'report.html');
	writeFileSync(page, '<h1>Report</h1>');
	return { root: join(root, 'stills'), page };
}

describe('pageStills', () => {
	it('shoots a still in its own hidden, unfocusable, offscreen window and keeps it', async () => {
		const { root, page } = aPage();
		const stills = pageStills(root, () => undefined);
		const url = worktreePageUrl('ws1', '.context/report.html');

		expect(await stills.still(url, page)).toEqual(Buffer.from('still'));

		const [stage] = shots.stages;
		const [view] = shots.views;
		expect(stage?.options).toMatchObject({ show: false, focusable: false });
		expect(view?.options).toMatchObject({ webPreferences: { offscreen: true } });
		expect(stage?.holds).toEqual([view]);
		expect(stage?.destroyed).toBe(true);
		expect(view?.webContents.closed).toBe(true);
		expect(stills.holds(view?.webContents)).toBe(true);
		expect(existsSync(join(root, 'ws1'))).toBe(true);
	});

	it('reads a still back until its page changes, then shoots it again', async () => {
		const { root, page } = aPage();
		const stills = pageStills(root, () => undefined);
		const url = worktreePageUrl('ws1', '.context/report.html');

		await stills.still(url, page);
		await stills.still(url, page);
		expect(shots.stages).toHaveLength(1);

		const later = new Date(Date.now() + 60_000);
		utimesSync(page, later, later);
		await stills.still(url, page);
		expect(shots.stages).toHaveLength(2);
	});

	it('shoots a page that failed again only once its page changes', async () => {
		const { root, page } = aPage();
		const stills = pageStills(root, () => undefined);
		const url = worktreePageUrl('ws1', '.context/report.html');

		shots.loads = false;
		expect(await stills.still(url, page)).toBeNull();
		expect(await stills.still(url, page)).toBeNull();
		expect(shots.stages).toHaveLength(1);

		shots.loads = true;
		const later = new Date(Date.now() + 60_000);
		utimesSync(page, later, later);
		expect(await stills.still(url, page)).toEqual(Buffer.from('still'));
		expect(shots.stages).toHaveLength(2);
	});
});
