import { invoke } from '$shared/port/invoke';

class PersonalDataService {
	hides(site: string): Promise<boolean> {
		return invoke('browser.hides-personal-data', { site });
	}

	setHides(site: string, hides: boolean): Promise<void> {
		return invoke('browser.set-hides-personal-data', { site, hides });
	}
}

export const personalDataService = new PersonalDataService();
