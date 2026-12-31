import {
	type ReviewCandidate,
	type ReviewHints,
	rankCandidates,
	sameReviewTitle,
	uniqueReviewCandidate,
} from "@/lib/paper/openreview-discovery";
import {
	type ReviewQuery,
	reviewFailure,
	searchOpenReview,
} from "@/lib/paper/openreview-lookup";

export function reviewSearchError(error: unknown) {
	const reason = reviewFailure(error);
	if (reason === "rateLimited") return "batchRateLimited";
	if (reason === "accessRequired" || reason === "verification")
		return "batchAccess";
	return "searchFailed";
}

/** Combine pages from one submitted query. An exact search can also return
 * papers citing the title. Never auto-open a partial page or a stale hint. */
export async function searchReviewPage(
	{ query, exact }: { query: ReviewQuery; exact: boolean },
	offset: number,
	previous: ReviewCandidate[] | undefined,
	hints?: ReviewHints,
) {
	const { candidates, nextOffset: next } = await searchOpenReview(
		query,
		offset,
	);
	const combined =
		offset || exact ? [...(previous ?? []), ...candidates] : candidates;
	const unique = [
		...new Map(combined.map((item) => [item.url, item])).values(),
	];
	if (!hints) return { items: unique, next, match: undefined };
	const matches = exact
		? unique.filter((item) => sameReviewTitle(hints.title, item.title))
		: [];
	const items = rankCandidates(
		hints,
		matches.length ? matches : unique,
		exact && !matches.length,
	);
	const match =
		exact && !offset && next === null
			? uniqueReviewCandidate(hints, unique)
			: undefined;
	return {
		items,
		next,
		match:
			match && candidates.some((item) => item.url === match.url)
				? match
				: undefined,
	};
}
