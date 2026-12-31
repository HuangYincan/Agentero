import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePlazaFeedReviews } from "@/components/plaza/plaza-feed-reviews";
import { ReviewPaperRow } from "@/components/plaza/plaza-openreview-papers";
import { Button } from "@/components/ui/button";
import { notifyError } from "@/lib/platform/notify";
import {
	type HuggingFacePaper,
	loadHuggingFacePapers,
} from "@/lib/plaza/huggingface";
import { type RecommendItem, recommendArxivLast } from "@/lib/recommend";

type Picks = {
	source: "arxiv" | "huggingface";
	papers: (RecommendItem | HuggingFacePaper)[];
};

// Read the existing recommendation run. Never generate embeddings or send
// library titles to either provider from the landing page.
async function loadPicks(
	vault: string | null,
	trending: boolean,
	signal: AbortSignal,
): Promise<Picks> {
	if (vault) {
		const stored = await recommendArxivLast(vault);
		if (stored?.items.length) return { source: "arxiv", papers: stored.items };
	}
	if (!trending || signal.aborted) return { source: "arxiv", papers: [] };
	const { papers } = await loadHuggingFacePapers({ mode: "trending" }, signal);
	return { source: "huggingface", papers };
}

export function OpenReviewRecommendations({
	vault,
	trending,
	active,
}: {
	vault: string | null;
	trending: boolean;
	active: boolean;
}) {
	const { t } = useTranslation("sidebar");
	const [result, setResult] = useState<Picks | "failed" | null>(null);
	useEffect(() => {
		if (!active || result) return;
		const controller = new AbortController();
		const { signal } = controller;
		queueMicrotask(async () => {
			if (signal.aborted) return;
			try {
				const picks = await loadPicks(vault, trending, signal);
				if (!signal.aborted) setResult(picks);
			} catch {
				if (!signal.aborted) {
					setResult("failed");
					notifyError(t("openReviewDiscovery.recommendationsFailed"));
				}
			}
		});
		return () => controller.abort();
	}, [active, result, vault, trending, t]);
	if (!result)
		return (
			<div
				role="status"
				className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground"
			>
				<Loader2 className="size-4 animate-spin" aria-hidden />
				{t("plaza.huggingfacePage.loading")}
			</div>
		);
	if (result === "failed" || !result.papers.length)
		return (
			<div className="flex flex-col items-center gap-3 py-6 text-sm text-muted-foreground">
				<span role="status">
					{t(
						result === "failed"
							? "openReviewDiscovery.recommendationsFailed"
							: "openReviewDiscovery.noRecommendations",
					)}
				</span>
				<Button
					type="button"
					variant="outline"
					size="sm"
					onClick={() => setResult(null)}
				>
					{t("plaza.arxivRec.retry")}
				</Button>
			</div>
		);
	return <RecommendedPapers picks={result} active={active} />;
}

function RecommendedPapers({
	picks,
	active,
}: {
	picks: Picks;
	active: boolean;
}) {
	const { t } = useTranslation("sidebar");
	const reviews = usePlazaFeedReviews(picks.papers, active);
	return (
		<>
			<p className="px-2 text-xs text-muted-foreground">
				{picks.source === "arxiv"
					? t("plaza.arxivRec.label")
					: t("openReviewDiscovery.trendingSource")}{" "}
				· {t("openReviewDiscovery.pickToCheck")}
			</p>
			<ul className="min-w-0 divide-y">
				{picks.papers.map((paper) => {
					const review = reviews.forCard(paper);
					const details =
						"authors" in paper && paper.authors.length
							? paper.authors.slice(0, 3).join(", ")
							: `arXiv:${paper.arxivId}`;
					return (
						<ReviewPaperRow
							key={paper.arxivId}
							title={paper.title}
							details={details}
							onOpen={review.open}
							label={review.label}
							badge={review.badge}
						/>
					);
				})}
			</ul>
			{reviews.dialog}
		</>
	);
}
