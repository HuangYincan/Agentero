import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePlazaFeedReviews } from "@/components/plaza/plaza-feed-reviews";
import { ReviewPaperRow } from "@/components/plaza/plaza-openreview-papers";
import { Button } from "@/components/ui/button";
import { commands } from "@/generated/bindings";
import { useSettings } from "@/hooks/use-app-stores";
import type { ReviewCandidate } from "@/lib/paper/openreview-discovery";
import { reviewFailure } from "@/lib/paper/openreview-lookup";
import { callCommand } from "@/lib/platform/ipc";
import { notifyError } from "@/lib/platform/notify";
import {
	isEmptyCorpusError,
	isNoCandidatesError,
	isNoEmbeddingError,
	recommendOpenReview,
} from "@/lib/recommend";
import type { EmbeddingSettings } from "@/lib/settings";
import { openSettingsWindow } from "@/lib/shell/settings-window";

function failure(error: unknown) {
	if (isNoEmbeddingError(error)) return "plaza.arxivRec.needsEmbedding";
	if (isEmptyCorpusError(error)) return "plaza.arxivRec.needsCorpus";
	if (isNoCandidatesError(error))
		return "openReviewDiscovery.noRecommendations";
	const reason = reviewFailure(error);
	if (reason === "verification" || reason === "accessRequired")
		return "openReviewDiscovery.blocked";
	if (reason === "rateLimited") return "paperInfo.reviews.rateLimited";
	return "openReviewDiscovery.recommendationsFailed";
}

type Picks = {
	embedding: EmbeddingSettings;
	result: ReviewCandidate[] | ReturnType<typeof failure>;
};

export function OpenReviewRecommendations({
	vault,
	active,
}: {
	vault: string;
	active: boolean;
}) {
	const { t } = useTranslation("sidebar");
	const embedding = useSettings((s) => s.embedding);
	const [picks, setPicks] = useState<Picks | null>(null);
	const result = picks?.embedding === embedding ? picks.result : null;
	useEffect(() => {
		if (!active || result) return;
		let cancelled = false;
		queueMicrotask(async () => {
			if (cancelled) return;
			try {
				const papers = await recommendOpenReview(vault);
				if (!cancelled)
					setPicks({
						embedding,
						result: papers.length
							? papers
							: "openReviewDiscovery.noRecommendations",
					});
			} catch (error) {
				if (cancelled) return;
				const reason = failure(error);
				setPicks({ embedding, result: reason });
				if (reason === "openReviewDiscovery.recommendationsFailed")
					notifyError(t(reason));
			}
		});
		return () => {
			cancelled = true;
		};
	}, [active, result, vault, embedding, t]);
	if (!result)
		return (
			<div
				role="status"
				className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground"
			>
				<Loader2 className="size-4 animate-spin" aria-hidden />
				{t("plaza.arxivRec.computing")}
			</div>
		);
	if (typeof result === "string") {
		const configure = result === "plaza.arxivRec.needsEmbedding";
		return (
			<div className="flex flex-col items-center gap-3 py-6 text-sm text-muted-foreground">
				<span role="status">{t(result)}</span>
				{result === "openReviewDiscovery.blocked" ? (
					<OpenReviewLogin onSuccess={() => setPicks(null)} />
				) : (
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() =>
							configure ? openSettingsWindow("agent") : setPicks(null)
						}
					>
						{t(
							configure
								? "plaza.arxivRec.openSettings"
								: "plaza.arxivRec.retry",
						)}
					</Button>
				)}
			</div>
		);
	}
	return <RecommendedPapers papers={result} active={active} />;
}

function OpenReviewLogin({ onSuccess }: { onSuccess: () => void }) {
	const { t } = useTranslation("settings", {
		keyPrefix: "general.openreviewAuth",
	});
	const [pending, setPending] = useState(false);
	async function login() {
		setPending(true);
		try {
			if (await callCommand(() => commands.openreviewAuthLoginOpen()))
				onSuccess();
		} catch {
			notifyError(t("loginFailed"));
		} finally {
			setPending(false);
		}
	}
	return (
		<Button
			type="button"
			variant="outline"
			size="sm"
			disabled={pending}
			onClick={() => void login()}
		>
			{t(pending ? "loggingIn" : "login")}
		</Button>
	);
}

function RecommendedPapers({
	papers,
	active,
}: {
	papers: ReviewCandidate[];
	active: boolean;
}) {
	const { t } = useTranslation("sidebar");
	const reviews = usePlazaFeedReviews(papers, active);
	return (
		<>
			<p className="px-2 text-xs text-muted-foreground">
				{t("openReviewDiscovery.personalized")} ·{" "}
				{t("openReviewDiscovery.pickToCheck")}
			</p>
			<ul className="min-w-0 divide-y">
				{papers.map((paper) => {
					const review = reviews.forCard(paper);
					return (
						<ReviewPaperRow
							key={paper.url}
							title={paper.title}
							details={[paper.venue, paper.authors.slice(0, 3).join(", ")]
								.filter(Boolean)
								.join(" · ")}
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
