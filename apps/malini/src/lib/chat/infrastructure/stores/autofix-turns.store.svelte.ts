import type { AutofixSubject } from '$lib/chat/domain/autofix-prompt';
import type { SessionId } from '$lib/chat/domain/session';

type AutofixTurn = Readonly<{
	workstreamId: string;
	subject: AutofixSubject;
	sessionId: SessionId | null;
	then: () => void;
}>;

class AutofixTurnsStore {
	turns: readonly AutofixTurn[] = $state.raw([]);

	has(workstreamId: string, subject: AutofixSubject): boolean {
		return this.turns.some((turn) => isTurn(turn, workstreamId, subject));
	}

	begin(workstreamId: string, subject: AutofixSubject, then: () => void): void {
		this.turns = [...this.turns, { workstreamId, subject, sessionId: null, then }];
	}

	seat(workstreamId: string, subject: AutofixSubject, sessionId: SessionId): void {
		this.turns = this.turns.map((turn) =>
			isTurn(turn, workstreamId, subject) ? { ...turn, sessionId } : turn,
		);
	}

	end(workstreamId: string, subject: AutofixSubject): void {
		this.turns = this.turns.filter((turn) => !isTurn(turn, workstreamId, subject));
	}
}

function isTurn(turn: AutofixTurn, workstreamId: string, subject: AutofixSubject): boolean {
	return turn.workstreamId === workstreamId && turn.subject === subject;
}

export const autofixTurnsStore = new AutofixTurnsStore();
