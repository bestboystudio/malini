import { describe, expect, it } from 'vitest';
import { paintBoxes } from './personal-page';

const SIZE = { width: 20, height: 20 };
const PAGE = 0x11;

function bitmap(): Buffer {
	return Buffer.alloc(SIZE.width * SIZE.height * 4, PAGE);
}

function pixel(image: Buffer, x: number, y: number): number[] {
	const at = (y * SIZE.width + x) * 4;
	return [...image.subarray(at, at + 4)];
}

describe('paintBoxes', () => {
	it('covers a box and its padding in device pixels and leaves the rest', () => {
		const image = bitmap();
		paintBoxes(image, SIZE, [{ x: 3, y: 3, width: 1, height: 1 }], {
			x: 0,
			y: 0,
			width: 10,
			height: 10,
		});
		expect(pixel(image, 2, 2)).toEqual([0x80, 0x80, 0x80, 0xff]);
		expect(pixel(image, 11, 11)).toEqual([0x80, 0x80, 0x80, 0xff]);
		expect(pixel(image, 1, 2)).toEqual([PAGE, PAGE, PAGE, PAGE]);
		expect(pixel(image, 12, 11)).toEqual([PAGE, PAGE, PAGE, PAGE]);
		expect(pixel(image, 11, 12)).toEqual([PAGE, PAGE, PAGE, PAGE]);
	});

	it('places boxes relative to the captured area', () => {
		const shifted = bitmap();
		paintBoxes(shifted, SIZE, [{ x: 8, y: 8, width: 1, height: 1 }], {
			x: 5,
			y: 5,
			width: 10,
			height: 10,
		});
		const plain = bitmap();
		paintBoxes(plain, SIZE, [{ x: 3, y: 3, width: 1, height: 1 }], {
			x: 0,
			y: 0,
			width: 10,
			height: 10,
		});
		expect(shifted.equals(plain)).toBe(true);
	});

	it('clamps boxes that reach past the image', () => {
		const image = bitmap();
		const area = { x: 0, y: 0, width: 10, height: 10 };
		expect(paintBoxes(image, SIZE, [{ x: -50, y: 8, width: 100, height: 100 }], area)).toBe(1);
		expect(paintBoxes(image, SIZE, [{ x: 40, y: 40, width: 5, height: 5 }], area)).toBe(0);
		expect(pixel(image, 0, 19)).toEqual([0x80, 0x80, 0x80, 0xff]);
		expect(pixel(image, 19, 12)).toEqual([0x80, 0x80, 0x80, 0xff]);
		expect(pixel(image, 0, 11)).toEqual([PAGE, PAGE, PAGE, PAGE]);
		expect(image.length).toBe(SIZE.width * SIZE.height * 4);
	});
});
