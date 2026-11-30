// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { CSS_PATH } from './picker-page';

const pathInPage: unknown = (0, eval)(`(markup, selector) => {
	document.body.innerHTML = markup;
	const element = document.querySelector(selector);
	const path = (${CSS_PATH})(element);
	return [path, document.querySelector(path) === element];
}`);

function pathOf(markup: string, selector: string): string {
	if (typeof pathInPage !== 'function') throw new Error('the selector program did not load');
	const answer: unknown = pathInPage(markup, selector);
	if (!Array.isArray(answer) || typeof answer[0] !== 'string') {
		throw new Error(`the selector program named nothing for ${selector}`);
	}
	expect(answer[1]).toBe(true);
	return answer[0];
}

describe('the selector a pick carries', () => {
	const PAGE = `<main id="app"><h1 class="title s-Zp10jLLCVhnZ">Pricing</h1><button class="buy primary svelte-1x2y3z" type="button">Buy</button></main>`;

	it('stops at the nearest unique id and keeps up to two readable classes', () => {
		expect(pathOf(PAGE, 'button')).toBe('main#app > button.buy.primary');
		expect(pathOf(PAGE, 'h1')).toBe('main#app > h1.title');
	});

	it('numbers siblings of one tag so the selector finds only the picked one', () => {
		const list = '<ul><li>One</li><li class="on">Two</li><li>Three</li></ul>';
		expect(pathOf(list, 'li.on')).toBe('body > ul > li.on:nth-of-type(2)');
	});

	it('skips an id the page uses twice', () => {
		const twins = '<div id="card"><p>A</p></div><div id="card"><p>B</p></div>';
		expect(pathOf(twins, 'div:nth-of-type(2) > p')).toBe('body > div:nth-of-type(2) > p');
	});

	it('names the body itself', () => {
		expect(pathOf('<p>Hi</p>', 'body')).toBe('body');
	});
});
