export type ScratchpadArgs = Readonly<{ repositoryFullName: string }>;

export type SaveScratchpadArgs = ScratchpadArgs & Readonly<{ content: string }>;

export type SetScratchpadSyncArgs = ScratchpadArgs & Readonly<{ enabled: boolean }>;

export type ScratchpadSync = Readonly<{
	repositoryFullName: string;
	enabled: boolean;
	home: string | null;
	syncedAt: string | null;
	error: string | null;
	people: readonly string[];
	waitingFor: string | null;
	requestedBy: readonly string[];
}>;

export type ScratchpadShareRequest = Readonly<{
	repositoryFullName: string;
	people: readonly string[];
}>;

export type ScratchpadShareAcceptedEvent = Readonly<{ repositoryFullName: string; owner: string }>;

export type ScratchpadSyncedEvent = Readonly<{
	repositoryFullName: string;
	people: readonly string[];
}>;

export const SCRATCHPAD_CONTENT_MAX_LENGTH = 4_000_000;

export const REPOSITORY_FULL_NAME_MAX_LENGTH = 300;
