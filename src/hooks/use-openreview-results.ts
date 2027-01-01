import { useEffect, useEffectEvent, useState } from "react";
import type { OpenReviewResult } from "@/generated/bindings";
import type {
	ReviewProblem,
	ReviewSummary,
} from "@/lib/paper/openreview-discovery";
import { checkReviewResults } from "@/lib/paper/openreview-reader";
import type { PaperMetadata } from "@/lib/paper/types";

export const REVIEW_PAGE_SIZE = 8;
type CheckError = { url: string; reason: ReviewProblem };

/** Only the most recent page stays available for an immediate preview.
 * Unowned discussions never create a directory in the library. */
export function useOpenReviewResults(
	urls: readonly string[],
	owners: ReadonlyMap<string, PaperMetadata>,
	active: boolean,
) {
	const [summaries, setSummaries] = useState(
		() => new Map<string, (ReviewSummary & { title?: string | null }) | null>(),
	);
	const [previews, setPreviews] = useState(
		() => new Map<string, OpenReviewResult>(),
	);
	const [paused, setPaused] = useState(false);
	const [error, setError] = useState<CheckError | null>(null);
	const [pending, setPending] = useState<string | null>(null);
	function remember(
		url: string,
		summary?: ReviewSummary,
		result?: OpenReviewResult,
		problem?: ReviewProblem,
	) {
		setPreviews((prev) => {
			const next = new Map(prev);
			next.delete(url);
			if (result && !result.cachePath) {
				next.set(url, result);
				const first = next.keys().next().value;
				if (first && next.size > REVIEW_PAGE_SIZE) next.delete(first);
			}
			return next;
		});
		setSummaries((prev) => {
			const next = new Map(prev);
			if (summary) next.set(url, { ...summary, title: result?.forum.title });
			else if (problem === "notPublic") next.set(url, null);
			else next.delete(url);
			return next;
		});
		if (problem && problem !== "notPublic") {
			setError({ url, reason: problem });
			setPaused(true);
		} else {
			setError((prev) => (prev?.url === url ? null : prev));
		}
	}
	const checked = useEffectEvent((url: string) => summaries.has(url));
	const owner = useEffectEvent((url: string) => owners.get(url));
	const record = useEffectEvent(remember);
	useEffect(() => {
		if (!active || paused) return;
		const controller = new AbortController();
		void checkReviewResults(urls, {
			signal: controller.signal,
			checked: (url) => checked(url),
			owner: (url) => owner(url),
			record: (...args) => record(...args),
			pending: setPending,
		});
		return () => controller.abort();
	}, [urls, active, paused]);
	return {
		summaries,
		paused,
		error,
		pending: active && !paused ? pending : null,
		preview: (url: string) => previews.get(url),
		remember,
		pause: () => setPaused(true),
		resume: () => {
			setError(null);
			setPaused(false);
		},
	};
}
