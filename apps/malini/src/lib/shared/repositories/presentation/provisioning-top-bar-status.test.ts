import { describe, expect, it, vi } from 'vitest';
import type { WorkstreamProvisioningRecord } from '$shared/repositories/domain/provisioning';
import { provisioningTopBarStatus, setupStepTopBarStatus } from './provisioning-top-bar-status';

function record(failure: string | null): WorkstreamProvisioningRecord {
	return {
		plan: {
			workstreamId: 'ws-a',
			projectId: 'local__rabbits__hutch',
			projectRepoPath: null,
			cloneProgressId: 'rabbits__hutch',
			repoUrl: 'https://github.com/rabbits/hutch.git',
			repositoryFullName: 'rabbits/hutch',
			name: 'Signal Arc',
			branch: 'malini/ws-a',
			baseBranch: 'main',
		},
		phase: 'cloning',
		clonePercent: null,
		failure,
		startedAt: 0,
	};
}

const noRetry = (): void => undefined;

describe('the provisioning top bar status', () => {
	it('stays out of the top bar once setup is done', () => {
		expect(provisioningTopBarStatus(null, false, noRetry)).toBeNull();
	});

	it('shows setup in progress as a busy status with no button', () => {
		const status = provisioningTopBarStatus({ ...record(null), phase: 'syncing' }, false, noRetry);

		expect(status).toMatchObject({
			title: 'Setting up workstream',
			branch: 'malini/ws-a',
			headline: {
				tone: 'idle',
				busy: true,
				label: 'Setting up',
				detail: 'Updating main from origin',
				tooltip: null,
			},
			action: null,
		});
		expect(status?.remoteFailure ?? null).toBeNull();
	});

	it('counts the clone up while the repository is cloning', () => {
		expect(
			provisioningTopBarStatus({ ...record(null), clonePercent: 42 }, false, noRetry)?.headline
				?.detail,
		).toBe('Cloning 42%');
	});

	it('asks for a retry of a failed setup', () => {
		const onRetry = vi.fn();
		const status = provisioningTopBarStatus(record('disk full'), false, onRetry);

		expect(status).toMatchObject({
			title: 'Workstream setup did not finish',
			remoteFailure: 'disk full',
			headline: {
				tone: 'needs-you',
				busy: false,
				label: 'Needs you',
				detail: 'Setup failed',
				tooltip: 'disk full. Continue this workstream’s setup from where it stopped',
			},
			action: {
				label: 'Retry',
				ariaLabel: 'Retry this workstream’s setup',
				disabled: false,
			},
		});

		void status?.action?.onInvoke();
		expect(onRetry).toHaveBeenCalledOnce();
	});

	it('holds the retry while it runs', () => {
		expect(provisioningTopBarStatus(record('disk full'), true, noRetry)).toMatchObject({
			headline: { busy: true, detail: 'Retrying setup' },
			action: { disabled: true },
		});
	});

	it('tells the user to sign in to GitHub when git could not authenticate', () => {
		const status = provisioningTopBarStatus(
			record('Authentication failed for repo'),
			false,
			noRetry,
		);

		expect(status?.action?.ariaLabel).toBe(
			'Retry this workstream’s setup after signing in to GitHub',
		);
		expect(status?.headline?.tooltip).toBe(
			'Authentication failed for repo. Sign in to GitHub in Settings, then retry',
		);
	});

	it('does not repeat a sign-in remedy the failure already names', () => {
		const failure =
			'GitHub rejected the sign-in. Sign in to GitHub again in Settings, then try again.';
		expect(provisioningTopBarStatus(record(failure), false, noRetry)?.headline?.tooltip).toBe(
			`${failure} Then retry this workstream’s setup`,
		);
	});

	it('sends a failed setup step to the top bar with the action of that step', () => {
		const handlers = {
			onCheckoutAction: vi.fn(),
			onAutofixInstall: vi.fn(),
			onDismissInstall: vi.fn(),
		};
		const done = {
			key: 'copy',
			state: 'done',
			label: 'Made a fresh copy',
			detail: null,
			action: null,
		} as const;
		const signedOut = {
			key: 'checkout',
			state: 'failed',
			label: 'Cannot clone rabbits/hutch again',
			detail: 'GitHub is signed out',
			action: 'sign-in',
			actionLabel: 'Sign in to GitHub',
		} as const;
		const install = {
			key: 'install',
			state: 'failed',
			label: 'Install failed',
			detail: 'ENOENT',
			action: 'autofix-install',
		} as const;

		expect(setupStepTopBarStatus([done], 'malini/ws-a', handlers)).toBeNull();
		const signIn = setupStepTopBarStatus([done, signedOut, install], 'malini/ws-a', handlers);
		expect(signIn?.headline).toEqual({
			tone: 'needs-you',
			busy: false,
			label: 'Needs you',
			detail: 'Cannot clone rabbits/hutch again',
			tooltip: 'Cannot clone rabbits/hutch again. GitHub is signed out',
		});
		expect(signIn?.action?.label).toBe('Sign in to GitHub');
		void signIn?.action?.onInvoke();
		expect(handlers.onCheckoutAction).toHaveBeenCalledExactlyOnceWith('sign-in');

		const autofix = setupStepTopBarStatus([done, install], 'malini/ws-a', handlers);
		expect(autofix?.action?.label).toBe('Autofix');
		void autofix?.action?.onInvoke();
		void autofix?.secondaryAction?.onInvoke();
		expect(handlers.onAutofixInstall).toHaveBeenCalledOnce();
		expect(handlers.onDismissInstall).toHaveBeenCalledOnce();
	});

	it('shows a checkout Malini mends as setup in progress, with the clone percent', () => {
		const handlers = {
			onCheckoutAction: vi.fn(),
			onAutofixInstall: vi.fn(),
			onDismissInstall: vi.fn(),
		};
		const mending = {
			key: 'checkout',
			state: 'busy',
			label: 'Linking the folder to git',
			detail: 'Your files stay',
			action: null,
		} as const;
		expect(setupStepTopBarStatus([mending], null, handlers)).toMatchObject({
			headline: {
				tone: 'idle',
				busy: true,
				label: 'Setting up',
				detail: 'Linking the folder to git',
			},
			action: null,
		});
		const cloning = {
			...mending,
			label: 'Cloning rabbits/hutch again',
			detail: 'Its copy on this Mac is gone. 38%',
			clonePercent: 38,
		} as const;
		expect(setupStepTopBarStatus([cloning], null, handlers)?.headline?.detail).toBe(
			'Cloning again. 38%',
		);
	});
});
