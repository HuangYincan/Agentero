import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { openReviewSourceHref } from "@/lib/paper/external-links";
import {
	type ReviewCandidate,
	type ReviewHints,
	uniqueReviewCandidate,
} from "@/lib/paper/openreview-discovery";
import type { ReviewQuery } from "@/lib/paper/openreview-lookup";
import {
	reviewSearchError,
	searchReviewPage,
} from "@/lib/paper/openreview-search";
import { notifyError } from "@/lib/platform/notify";

export function useReviewSearch(
	hints?: ReviewHints,
	initial?: ReviewCandidate[],
	onMatch?: (candidate: ReviewCandidate) => void,
) {
	const { t } = useTranslation("sidebar", { keyPrefix: "openReviewDiscovery" });
	const [query, setQuery] = useState<ReviewQuery>({
		term: hints?.title ?? "",
		byAuthor: false,
		group: "",
	});
	const [items, setItems] = useState(initial);
	const [pending, setPending] = useState<"match" | "search" | "replace" | null>(
		null,
	);
	const busy = pending !== null;
	const [error, setError] = useState<
		"invalid" | "batchRateLimited" | "batchAccess" | "searchFailed" | null
	>(null);
	const [next, setNext] = useState<number | null>(null);
	const generation = useRef(0);
	const submitted = useRef({ query, exact: false });
	const url = openReviewSourceHref(query.term);
	function change(patch: Partial<ReviewQuery>) {
		const { byAuthor } = patch;
		setQuery({
			...query,
			...patch,
			...(byAuthor !== undefined && byAuthor !== query.byAuthor && hints
				? { term: byAuthor ? (hints.authors[0] ?? "") : hints.title }
				: {}),
		});
		setError(null);
		setNext(null);
		if (items?.length === 0 || (!hints && patch.term === ""))
			setItems(undefined);
	}
	async function run(offset = 0, exactTitle?: string) {
		const term = query.term.trim();
		if (!term || busy) return;
		setError(null);
		if (!offset) {
			setItems(undefined);
			setNext(null);
		}
		if (url) {
			setItems([{ url, title: url, authors: [], venue: null }]);
			return;
		}
		if (/^(?:https?:\/\/|(?:www\.)?openreview\.net\/)/i.test(term)) {
			setError("invalid");
			return;
		}
		const id = ++generation.current;
		setPending(
			exactTitle ? "match" : !offset && items?.length ? "replace" : "search",
		);
		try {
			// Pagination must reuse the quoted title even though the input stays editable.
			if (!offset)
				submitted.current = {
					query: exactTitle ? { ...query, term: exactTitle } : query,
					exact: !!exactTitle,
				};
			const page = await searchReviewPage(
				submitted.current,
				offset,
				items,
				hints,
			);
			if (id !== generation.current) return;
			setItems(page.items);
			setNext(page.next);
			if (page.match) onMatch?.(page.match);
		} catch (e) {
			if (id !== generation.current) return;
			if (exactTitle) setItems(initial);
			const message = reviewSearchError(e);
			setError(message);
			notifyError(t(message));
		} finally {
			if (id === generation.current) setPending(null);
		}
	}
	const matchOnOpen = useEffectEvent(() => {
		if (!onMatch || !hints || url) return;
		// Batch suggestions may come from a partial page. If there is no clear
		// winner there, keep those choices without spending another request.
		if (initial?.length && !uniqueReviewCandidate(hints, initial)) return;
		const title = hints.title.replace(/[\s"\\]+/g, " ").trim();
		if (!title || title.length > 510 || /^https?:\/\//i.test(title)) return;
		void run(0, `"${title}"`);
	});
	useEffect(() => {
		// Don't duplicate a query when React probes the picker mount in StrictMode.
		const id = generation.current;
		queueMicrotask(() => {
			if (id === generation.current) matchOnOpen();
		});
		return () => {
			generation.current++;
		};
	}, []);
	return { items, query, busy, pending, error, next, change, run, url };
}

export type ReviewSearchState = ReturnType<typeof useReviewSearch>;
