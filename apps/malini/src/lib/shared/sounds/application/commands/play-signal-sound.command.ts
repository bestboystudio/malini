import { toast } from '$hyper-ui/components/toast';
import { goto } from '$shared/router/navigation';
import { LOOK_SETTINGS_HREF } from '$shared/router/routes-hrefs';
import { playableSound, type SoundSignal } from '$shared/sounds/domain/sounds';
import { soundsService } from '$shared/sounds/infrastructure/services/sounds.service';
import { soundsStore } from '$shared/sounds/infrastructure/stores/sounds.store.svelte';
import { playSoundCommand } from './play-sound.command';

export function playSignalSoundCommand(signal: SoundSignal): void {
	void (async () => {
		try {
			if (!soundsStore.choices) soundsStore.loaded(await soundsService.load());
			const choices = soundsStore.choices;
			if (!choices) return;
			const sound = playableSound(choices[signal], signal, soundsStore.custom);
			if (!sound) return;
			playSoundCommand(sound);
			if (signal === 'finished' && !soundsStore.noted) noteSounds(sound);
		} catch (error) {
			console.error('[malini sounds] could not play the sound for this moment', error);
		}
	})();
}

const NOTE_MS = 12_000;

function noteSounds(sound: string): void {
	soundsStore.noted = true;
	toast.info('Wait, you also heard it? Sounded like an agent finishing its work…', {
		ttlMs: NOTE_MS,
		actions: [
			{ label: 'Play again', keepOpen: true, onclick: () => playSoundCommand(sound) },
			{ label: 'Change', onclick: () => void goto(LOOK_SETTINGS_HREF) },
		],
	});
	void soundsService.note().catch((error: unknown) => {
		console.error('[malini sounds] could not remember the sounds note', error);
	});
}
