import { MaliniError, SHARED_ERROR_VERDICTS, type ErrorVerdicts } from '$main/errors';

const SCRATCHPAD_ERROR_VERDICTS = {
	...SHARED_ERROR_VERDICTS,
	'public-repository': 'expected',
	'not-on-github': 'expected',
	'no-plan-repository': 'expected',
	'plan-race': 'expected',
} as const satisfies ErrorVerdicts;

export class ScratchpadError extends MaliniError<keyof typeof SCRATCHPAD_ERROR_VERDICTS> {
	constructor(kind: keyof typeof SCRATCHPAD_ERROR_VERDICTS, message: string) {
		super('ScratchpadError', SCRATCHPAD_ERROR_VERDICTS, kind, message);
	}
}
