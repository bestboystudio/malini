import { realpath, stat } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { net, protocol, type CustomScheme, type Session } from 'electron';
import { BROWSER_WORKTREE_SCHEME, stillPageUrl } from '$contract/browser';
import { isInsideDirectory } from '$main/fs/paths';
import { AGENT_ATTACHMENTS_PATH } from '$main/git/paths';
import { BrowserError } from '../browser.platform';
import type { PageStills } from './page-stills';

const APP_MANAGED_DIR = dirname(AGENT_ATTACHMENTS_PATH);
const PAGE = /\.html?$/iu;
const PLAIN_TEXT = /\.(?:md|markdown|txt|csv|json)$/iu;
const DOCTYPE = /^(?:\xEF\xBB\xBF)?\s*<!doctype[^>]*>/iu;
// ponytail: only the nearest scroller moves, so a target inside a nested scroller leaves the page itself still; walk the page's scrollers if a preview needs both
const CONTAINED_SCROLL = Buffer.from(
	"<script>{const scroll=Element.prototype.scrollIntoView;Element.prototype.scrollIntoView=function(options){const contained={...(typeof options==='object'&&options!==null?options:{block:options===false?'end':'start'}),container:'nearest'};if(innerHeight>0)return scroll.call(this,contained);const sized=()=>{if(innerHeight===0)return;removeEventListener('resize',sized);scroll.call(this,contained)};addEventListener('resize',sized)}}</script>",
);
const FOCUS_STAYS_WHERE_THE_USER_PUT_IT = Buffer.from(
	"<script>for(const[owner,name]of[[HTMLElement.prototype,'focus'],[SVGElement.prototype,'focus'],[HTMLInputElement.prototype,'select'],[HTMLTextAreaElement.prototype,'select'],[window,'focus']]){const call=owner[name];owner[name]=function(...args){if(document.hasFocus())return call.apply(this,args)}}for(const[owner,name]of[[HTMLDialogElement.prototype,'show'],[HTMLDialogElement.prototype,'showModal'],[HTMLElement.prototype,'showPopover'],[HTMLElement.prototype,'togglePopover']]){const call=owner[name];owner[name]=function(...args){if(document.hasFocus()||this.inert)return call.apply(this,args);this.inert=true;try{return call.apply(this,args)}finally{this.inert=false}}}</script>",
);
const KEPT_IN_FRAME = Buffer.concat([CONTAINED_SCROLL, FOCUS_STAYS_WHERE_THE_USER_PUT_IT]);

export function declareWorktreeScheme(otherSchemes: readonly CustomScheme[] = []): void {
	protocol.registerSchemesAsPrivileged([
		{
			scheme: BROWSER_WORKTREE_SCHEME,
			privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
		},
		...otherSchemes,
	]);
}

export function serveWorktreeFiles(
	worktreeOf: (host: string) => string | null,
	stills: Pick<PageStills, 'still'>,
): (partition: Session) => void {
	const serve =
		(framedInMalini: boolean) =>
		async (request: Request): Promise<Response> => {
			const url = new URL(request.url);
			const worktree = worktreeOf(url.hostname);
			const file = worktree ? await worktreeFile(worktree, decodeURIComponent(url.pathname)) : null;
			if (!file)
				return new Response(`${url.pathname} is not a file in this worktree.`, { status: 404 });
			const stillOf = framedInMalini ? stillPageUrl(request.url) : null;
			if (stillOf !== null)
				return stillResponse(await stills.still(stillOf, file).catch(() => null));
			const response = await net.fetch(pathToFileURL(file).href);
			return served(
				file,
				framedInMalini && PAGE.test(file) ? await keepInFrame(response) : response,
			);
		};
	protocol.handle(BROWSER_WORKTREE_SCHEME, serve(true));
	return (partition) => partition.protocol.handle(BROWSER_WORKTREE_SCHEME, serve(false));
}

async function keepInFrame(response: Response): Promise<Response> {
	const page = Buffer.from(await response.arrayBuffer());
	const at = DOCTYPE.exec(page.toString('latin1', 0, 1024))?.[0].length ?? 0;
	const headers = new Headers(response.headers);
	headers.delete('Content-Length');
	return new Response(Buffer.concat([page.subarray(0, at), KEPT_IN_FRAME, page.subarray(at)]), {
		status: response.status,
		headers,
	});
}

function stillResponse(still: Buffer | null): Response {
	if (still === null)
		return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
	return new Response(new Uint8Array(still), {
		headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' },
	});
}

export function served(file: string, response: Response): Response {
	const headers = new Headers(response.headers);
	headers.set('Cache-Control', 'no-store');
	if (PLAIN_TEXT.test(file)) headers.set('Content-Type', 'text/plain; charset=utf-8');
	return new Response(response.body, { status: response.status, headers });
}

// ponytail: a file that is not a page opens in the app macOS picks for its type; open it with the https handler's app if that matters
export async function outsideUrl(
	page: string,
	worktreeOf: (host: string) => string | null,
): Promise<string> {
	const url = URL.parse(page);
	if (url?.protocol === 'http:' || url?.protocol === 'https:') return url.href;
	if (url?.protocol !== `${BROWSER_WORKTREE_SCHEME}:`)
		throw new BrowserError('bad-url', `${page || 'This tab'} cannot open outside Malini.`);
	const path = decodeURIComponent(url.pathname);
	const worktree = worktreeOf(url.hostname);
	const file = worktree === null ? null : await worktreeFile(worktree, path);
	if (file === null)
		throw new BrowserError('outside-worktree', `${path} is not a file in this worktree.`);
	const outside = pathToFileURL(file);
	outside.search = url.search;
	outside.hash = url.hash;
	return outside.href;
}

export async function worktreeFile(worktree: string, pathname: string): Promise<string | null> {
	try {
		const root = await realpath(worktree);
		const target = await realpath(join(root, pathname));
		const file = (await stat(target)).isDirectory()
			? await realpath(join(target, 'index.html'))
			: target;
		const inside = relative(root, file);
		return isInsideDirectory(root, file) &&
			inside !== APP_MANAGED_DIR &&
			!inside.startsWith(`${APP_MANAGED_DIR}/`) &&
			(await stat(file)).isFile()
			? file
			: null;
	} catch {
		return null;
	}
}
