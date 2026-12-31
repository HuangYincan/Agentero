import { commands } from "@/generated/bindings";
import type { ReviewProblem } from "@/lib/paper/openreview-discovery";
import { type ApiError, callCommand } from "@/lib/platform/ipc";

export type ReviewQuery = { term: string; byAuthor: boolean; group: string };

export function searchOpenReview(
	{ term, byAuthor, group }: ReviewQuery,
	offset = 0,
) {
	return callCommand(() =>
		commands.paperOpenreviewSearch(term.trim(), byAuthor, group.trim(), offset),
	);
}

export function reviewFailure(error: unknown): ReviewProblem {
	switch ((error as ApiError)?.code) {
		case "openreview_verification_required":
			return "verification";
		case "openreview_access_required":
			return "accessRequired";
		case "openreview_not_public":
			return "notPublic";
		case "openreview_rate_limited":
			return "rateLimited";
		default:
			return "failed";
	}
}
