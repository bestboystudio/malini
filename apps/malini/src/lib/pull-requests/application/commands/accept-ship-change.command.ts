import { toast } from '$hyper-ui/components/toast';
import { aboutWorkstream } from '$shared/errors/toast-subject';
import { goto } from '$shared/router/navigation';
import { REPOSITORIES_HREF, workstreamHref } from '$shared/router/routes-hrefs';
import { page } from '$shared/router/state';
import { playSignalSoundCommand } from '$shared/sounds/sounds.api';
import {
	pullRequestNeedsYouAnnouncement,
	type PullRequestShipChange,
} from '$lib/pull-requests/domain/pull-request-ship';
import { pullRequestShipAggregate } from '$lib/pull-requests/infrastructure/aggregates/pull-request-ship.aggregate.svelte';
import { pullRequestStateAggregate } from '$lib/pull-requests/infrastructure/aggregates/pull-request-state.aggregate.svelte';

export { acceptShipChangeCommand };

function acceptShipChangeCommand(change: PullRequestShipChange, workstreamName: string): void {
	const { workstreamId } = change;
	const previous = pullRequestShipAggregate.shipFor(workstreamId);
	pullRequestShipAggregate.accept(workstreamId, change.ship);
	if (change.mergedPullRequestNumber !== null) {
		pullRequestStateAggregate.observe(workstreamId, 'merged');
		playSignalSoundCommand('merged');
		if (!previous?.keep && page.params.workstreamId === workstreamId) void goto(REPOSITORIES_HREF);
	}

	const announcement = pullRequestNeedsYouAnnouncement(previous, change, workstreamName);
	if (!announcement) return;
	toast.warning(
		announcement,
		aboutWorkstream(workstreamId, {
			actions: [{ label: 'Open', onclick: () => void goto(workstreamHref(workstreamId)) }],
		}),
	);
}
