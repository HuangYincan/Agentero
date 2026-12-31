import { Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
	MoreReviewResults,
	OpenReviewSearch,
	ReviewSearchFeedback,
} from "@/components/paper/openreview-search";
import { PaperTitle } from "@/components/paper/paper-title";
import { useReviewSearch } from "@/hooks/use-review-search";
import {
	type ReviewCandidate,
	type ReviewHints,
	sameReviewTitle,
} from "@/lib/paper/openreview-discovery";

export function OpenReviewPicker({
	hints,
	initial,
	onSelect,
	draft = false,
	matchOnOpen = false,
}: {
	hints: ReviewHints;
	initial?: ReviewCandidate[];
	onSelect: (candidate: ReviewCandidate) => void;
	draft?: boolean;
	matchOnOpen?: boolean;
}) {
	const { t } = useTranslation("sidebar", { keyPrefix: "openReviewDiscovery" });
	const search = useReviewSearch(
		hints,
		initial,
		matchOnOpen ? onSelect : undefined,
	);
	if (search.pending === "match") {
		return (
			<div
				className="flex items-center gap-2 py-2 text-xs text-muted-foreground"
				role="status"
			>
				<Loader2 aria-hidden className="size-3.5 animate-spin" />
				{t("matching")}
			</div>
		);
	}
	const sameTitle =
		matchOnOpen &&
		search.items?.every((item) => sameReviewTitle(hints.title, item.title));
	return (
		<div className="flex min-h-0 flex-col gap-2">
			<OpenReviewSearch
				appearance="picker"
				search={search}
				onPaste={onSelect}
			/>
			<ReviewSearchFeedback search={search} />
			{!search.error && search.items?.length !== 0 && (
				<p className="text-xs text-muted-foreground">
					{t(
						draft
							? "draftHint"
							: sameTitle && (search.items?.length ?? 0) > 1
								? "sameTitleHint"
								: "searchHint",
					)}
				</p>
			)}
			<div className="agentero-scroll min-h-0 divide-y overflow-y-auto overscroll-contain">
				{search.items?.map((item) => (
					<button
						type="button"
						className="group flex w-full flex-col gap-1 rounded-md px-2 py-2.5 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
						onClick={() => onSelect(item)}
						key={item.url}
					>
						<span
							className="line-clamp-2 text-sm font-medium"
							title={item.title}
						>
							{sameTitle && item.venue ? (
								item.venue
							) : (
								<PaperTitle text={item.title} title="" />
							)}
						</span>
						<span
							className="line-clamp-2 text-xs text-muted-foreground"
							title={item.authors.join(", ")}
						>
							{item.authors.join(", ") || t("noAuthors")}
						</span>
						<span className="flex w-full items-center gap-2 text-xs">
							<span className="truncate text-muted-foreground">
								{!sameTitle && (item.venue || "OpenReview")}
								{!sameTitle && " · "}
								{item.url.split("id=")[1]}
							</span>
							<span className="ml-auto shrink-0 text-primary group-hover:underline">
								{t(draft ? "selectSubmission" : "preview")}
							</span>
						</span>
					</button>
				))}
				<MoreReviewResults search={search} />
			</div>
		</div>
	);
}
