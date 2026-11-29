import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from '@playwright/test';
import {
	captureFlow,
	createSourceRepo,
	expectCleanConsole,
	launchMalini,
	openWorkstream,
	promptContaining,
	releaseAutofix,
	seedWorkstream,
	withoutConsoleErrors,
} from './harness';

const WORKSTREAM = 'e2e-inspector-autofix-ws';
const FIX_PROMPT = "Malini's workstream inspector did not start";
const SAID = '$.ports must be an array of port names';

test('Autofix asks an agent to repair the file that stops the inspector, then starts it again', async () => {
	test.setTimeout(150_000);
	const app = await launchMalini({ allowedDiagnostics: [/workspace\.json/u] });
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { worktree } = await seedWorkstream(page, source, WORKSTREAM, 'Inspector autofix');
		const file = join(worktree, '.malini', 'workspace.json');
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, JSON.stringify({ ports: 'web' }));
		await openWorkstream(page, WORKSTREAM);

		const failure = page.getByTestId('inspector-runtime-error');
		await expect(failure).toContainText(SAID, { timeout: 30_000 });
		await expect(failure.getByRole('button', { name: 'Retry' })).toHaveCount(0);
		const toastFailure = page.getByText(/An extension could not start/u);
		await expect(toastFailure).toBeVisible();
		await captureFlow(app, 'inspector-autofix-offered');
		await failure.getByRole('button', { name: 'Autofix' }).click();
		await expect(failure.getByRole('status')).toHaveText('An agent reads the error');
		await expect(toastFailure).toHaveCount(0);
		await expect(failure.getByRole('button', { name: 'Autofix' })).toHaveCount(0);
		await expect.poll(() => promptContaining(page, WORKSTREAM, FIX_PROMPT)).not.toBeNull();
		const prompt = (await promptContaining(page, WORKSTREAM, FIX_PROMPT)) ?? '';
		expect(prompt).toContain(`\`${worktree}\``);
		expect(prompt).toContain(`> Invalid .malini/workspace.json: ${SAID}`);
		await captureFlow(app, 'inspector-autofixing');

		writeFileSync(file, JSON.stringify({ ports: ['web'] }));
		releaseAutofix(app);
		await expect(failure).toHaveCount(0, { timeout: 30_000 });
		await expect(
			page.getByTestId('extension-inspector-gutter').getByRole('button', { name: /^Changes/u }),
		).toBeVisible({ timeout: 30_000 });
		await captureFlow(app, 'inspector-autofixed');
		withoutConsoleErrors(app, /runtime activation failed/u);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});
