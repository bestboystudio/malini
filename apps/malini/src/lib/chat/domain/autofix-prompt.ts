export type AutofixSubject = 'checkout' | 'install' | 'inspector';

export type AutofixCase = Readonly<{ folder: string }> &
	(
		| Readonly<{
				subject: 'checkout';
				repository: string | null;
				branch: string;
				said: string | null;
		  }>
		| Readonly<{ subject: 'install'; command: string | null; said: string | null }>
		| Readonly<{ subject: 'inspector'; said: string }>
	);

const KEEP_WORK =
	'Keep every file and every uncommitted change in the checkout. Do not commit or push.';

export function autofixPrompt(problem: AutofixCase): string {
	switch (problem.subject) {
		case 'checkout':
			return checkoutPrompt(problem);
		case 'install':
			return installPrompt(problem);
		case 'inspector':
			return inspectorPrompt(problem);
	}
}

function checkoutPrompt({
	folder,
	repository,
	branch,
	said,
}: Extract<AutofixCase, { subject: 'checkout' }>): string {
	const status = `git -C "${folder}" status`;
	return [
		"Git cannot read this workstream's checkout. Make it work again.",
		'',
		`- Checkout: \`${folder}\``,
		`- Base repository, which holds its commits: ${repository === null ? 'unknown' : `\`${repository}\``}`,
		`- Branch: \`${branch}\``,
		said === null
			? `- Git gave no reason. Run \`${status}\` to see what it says.`
			: `- Git says: \`${said}\``,
		'',
		'Keep every file and every uncommitted change in the checkout. Never reset, clean, stash or check out over them, and copy anything before you move it.',
		'Stay on the branch. Do not commit or push.',
		`Stop once \`${status}\` works, and say in one line what was broken and what you changed.`,
	].join('\n');
}

function installPrompt({
	folder,
	command,
	said,
}: Extract<AutofixCase, { subject: 'install' }>): string {
	const install = command === null ? 'the install' : `\`${command}\``;
	return [
		"Malini's dependency install failed in this workstream. Make it pass.",
		'',
		`- Checkout: \`${folder}\``,
		command === null ? '- Malini did not record the command it ran.' : `- Malini ran: ${install}`,
		...(said === null ? ['- It gave no reason.'] : ['- It said:', quoted(said)]),
		'',
		'Malini runs the install in a sandbox that writes only to the checkout, temporary folders and the package caches in the home folder.',
		'If it failed to write somewhere else, such as with EPERM or "Operation not permitted", change nothing and say which path it tried to write.',
		`Otherwise fix the cause, and run ${install} to check it passes.`,
		KEEP_WORK,
		'Stop once it passes, and say in one line what was broken and what you changed. Malini runs the install again when you stop.',
	].join('\n');
}

function inspectorPrompt({ folder, said }: Extract<AutofixCase, { subject: 'inspector' }>): string {
	return [
		"Malini's workstream inspector did not start in this workstream. Make it start.",
		'',
		`- Checkout: \`${folder}\``,
		'- Malini said:',
		quoted(said),
		'',
		'The inspector reads `.malini/workspace.json` in the checkout, and the extensions that file turns on.',
		'If the error points at a file in the checkout, fix that file and keep what it asks for.',
		'If the cause is outside the checkout, change nothing and say what blocks it.',
		KEEP_WORK,
		'Stop once the cause is fixed, and say in one line what was broken and what you changed. Malini starts the inspector again when you stop.',
	].join('\n');
}

function quoted(text: string): string {
	return text
		.trim()
		.split('\n')
		.map((line) => `> ${line}`)
		.join('\n');
}
