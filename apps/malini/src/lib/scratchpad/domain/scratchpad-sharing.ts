import type {
	ScratchpadShareAcceptedEvent,
	ScratchpadShareRequest,
	ScratchpadSyncedEvent,
} from '$contract/scratchpad';

export const SCRATCHPAD_PULL_EVERY_MS = 30_000;

export function syncedLabel(syncedAt: string | null, now: number): string {
	const at = syncedAt === null ? Number.NaN : Date.parse(syncedAt);
	if (Number.isNaN(at)) return 'Not shared yet';
	const seconds = Math.max(0, Math.floor((now - at) / 1000));
	if (seconds < 3) return 'Shared just now';
	if (seconds < 60) return `Shared ${seconds} s ago`;
	if (seconds < 3600) return `Shared ${Math.floor(seconds / 60)} min ago`;
	if (seconds < 86_400) return `Shared ${Math.floor(seconds / 3600)} h ago`;
	return `Shared ${Math.floor(seconds / 86_400)} d ago`;
}

export function peopleLine(people: readonly string[]): string {
	const last = people.at(-1) ?? 'Someone';
	return people.length < 2 ? last : `${people.slice(0, -1).join(', ')} and ${last}`;
}

export function syncedLine(event: ScratchpadSyncedEvent): string | null {
	if (event.people.length === 0) return null;
	return `${peopleLine(event.people)} edited the scratchpad of ${event.repositoryFullName}`;
}

export function shareRequestLine(request: ScratchpadShareRequest): string {
	const verb = request.people.length > 1 ? 'want' : 'wants';
	return `${peopleLine(request.people)} ${verb} to share a scratchpad. Only collaborators of ${request.repositoryFullName} see it`;
}

export function shareAcceptedLine(event: ScratchpadShareAcceptedEvent): string {
	return `${event.owner} said yes. The scratchpad of ${event.repositoryFullName} is shared`;
}
