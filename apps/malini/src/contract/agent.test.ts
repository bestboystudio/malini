import { describe, expect, it } from 'vitest';
import {
	contextWindowOf,
	DEFAULT_CONTEXT_WINDOW,
	DEFAULT_VARIANT_COUNT,
	DEFAULT_WEB_ERRANDS,
	variantCountOf,
	webErrandsOf,
} from './agent';

describe('the context window a stored setting picks', () => {
	it('is 280K until the user picks one', () => {
		expect(contextWindowOf(undefined)).toBe(DEFAULT_CONTEXT_WINDOW);
		expect(contextWindowOf('')).toBe(DEFAULT_CONTEXT_WINDOW);
		expect(contextWindowOf('lots')).toBe(DEFAULT_CONTEXT_WINDOW);
	});

	it('keeps a pick on the slider and moves anything else to the nearest step on it', () => {
		expect(contextWindowOf('450000')).toBe(450_000);
		expect(contextWindowOf('284999')).toBe(280_000);
		expect(contextWindowOf('50000')).toBe(100_000);
		expect(contextWindowOf('2000000')).toBe(1_000_000);
	});
});

describe('the variant count a stored setting picks', () => {
	it('is 5 until the user picks one', () => {
		expect(variantCountOf(undefined)).toBe(DEFAULT_VARIANT_COUNT);
		expect(variantCountOf('')).toBe(DEFAULT_VARIANT_COUNT);
		expect(variantCountOf('many')).toBe(DEFAULT_VARIANT_COUNT);
	});

	it('keeps a pick on the slider and holds anything else to its ends', () => {
		expect(variantCountOf('3')).toBe(3);
		expect(variantCountOf('1')).toBe(2);
		expect(variantCountOf('40')).toBe(40);
		expect(variantCountOf('80')).toBe(50);
	});
});

describe('who runs web errands, as a stored setting picks', () => {
	it('is ask until the user or the agent picks', () => {
		expect(webErrandsOf(undefined)).toBe(DEFAULT_WEB_ERRANDS);
		expect(webErrandsOf('')).toBe('ask');
		expect(webErrandsOf('sometimes')).toBe('ask');
	});

	it('keeps always and never', () => {
		expect(webErrandsOf('always')).toBe('always');
		expect(webErrandsOf('never')).toBe('never');
	});
});
