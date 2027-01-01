import { useTranslation } from "react-i18next";
import { OpenReviewIcon } from "@/components/icons/paper-service-icons";
import { cn } from "@/lib/core/utils";
import { shortOpenReviewScore } from "@/lib/paper/openreview";
import {
	type ReviewListing,
	reviewOutcome,
	reviewProblemStatus,
} from "@/lib/paper/openreview-discovery";

export function OpenReviewBadge({
	listing,
	onClick,
	compact = false,
	className,
}: {
	listing: ReviewListing;
	onClick: () => void;
	compact?: boolean;
	className?: string;
}) {
	const { t } = useTranslation("sidebar", { keyPrefix: "openReviewDiscovery" });
	const { summary, url, candidates, problem } = listing;
	const count = candidates?.length ?? 0;
	const status = summary
		? summary.reviewCount === 0
			? t("empty")
			: summary.reviewCount === 1
				? t("oneReview")
				: t("reviewCount", { count: summary.reviewCount })
		: problem
			? t(reviewProblemStatus(problem))
			: url
				? t("unchecked")
				: count
					? t("suggested", { count })
					: t("find");
	const scores = summary?.ratings.map(shortOpenReviewScore) ?? [];
	const outcome = reviewOutcome(summary?.decision);
	const distinction =
		outcome === "accepted" || outcome === "unknown"
			? [summary?.decision, summary?.venue]
					.join(" ")
					.match(/\b(oral|spotlight)\b/i)?.[0]
					.toLowerCase()
			: null;
	const result =
		distinction === "oral" || distinction === "spotlight"
			? t(distinction)
			: outcome === "unknown" || outcome === "other"
				? null
				: t(outcome);
	const find = !url && !count && !problem;
	const label = find
		? status
		: [
				"OpenReview",
				summary?.venue,
				status,
				scores.length ? `${t("ratings")} ${scores.join(", ")}` : null,
				summary?.decision,
			]
				.filter(Boolean)
				.join(" · ");
	return (
		<button
			type="button"
			title={label}
			aria-label={label}
			aria-haspopup="dialog"
			onPointerDown={(e) => e.stopPropagation()}
			onMouseDown={(e) => e.stopPropagation()}
			onClick={(e) => {
				e.stopPropagation();
				onClick();
			}}
			onDoubleClick={(e) => e.stopPropagation()}
			className={cn(
				"inline-flex h-5 max-w-full min-w-0 shrink-0 items-center gap-1 rounded-md px-1 text-[11px] font-medium text-muted-foreground openreview-action transition-colors duration-(--motion-duration-micro) focus-visible:ring-2 focus-visible:ring-ring",
				summary?.reviewCount && "bg-muted/75 text-foreground",
				count > 0 && "bg-amber-500/10 text-amber-800 dark:text-amber-300",
				className,
			)}
		>
			<OpenReviewIcon className="size-3 shrink-0" />
			{(!compact || summary || !url || problem) && (
				<span className="min-w-0 truncate tabular-nums">
					{scores.length ? scores.join(" · ") : status}
				</span>
			)}
			{result && (
				<span
					className={cn(
						"shrink-0",
						outcome === "accepted" && "text-emerald-700 dark:text-emerald-400",
					)}
				>
					{result}
				</span>
			)}
		</button>
	);
}
