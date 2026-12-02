import { MINIMAP_PAGE_ARGUMENT } from '../../contract/minimap';
import { mountMap } from './map';
import { followViewport } from './viewport';

if (process.argv.includes(MINIMAP_PAGE_ARGUMENT)) {
	window.addEventListener('DOMContentLoaded', mountMap);
} else if (window === window.top && window.visualViewport) {
	followViewport(window.visualViewport);
}
