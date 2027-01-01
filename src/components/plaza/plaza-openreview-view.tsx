import { Library, Loader2, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { OpenReviewIcon } from "@/components/icons/paper-service-icons";
import { OpenReviewBadge } from "@/components/paper/openreview-badge";
import {
	OpenReviewDialog,
	type ReviewTarget,
} from "@/components/paper/openreview-discovery";
import { OpenReviewFilters } from "@/components/paper/openreview-filters";
import {
	MoreReviewResults,
	OpenReviewSearch,
	ReviewSearchFeedback,
} from "@/components/paper/openreview-search";
import { PaperTitle } from "@/components/paper/paper-title";
import { useReviewImports } from "@/components/plaza/plaza-openreview-import";
import {
	OpenReviewLibrary,
	ReviewCollection,
} from "@/components/plaza/plaza-openreview-papers";
import { OpenReviewRecommendations } from "@/components/plaza/plaza-openreview-recommendations";
import { Button } from "@/components/ui/button";
import {
	useLibraryStore,
	useSettings,
	useVaultStore,
} from "@/hooks/use-app-stores";
import {
	REVIEW_PAGE_SIZE,
	useOpenReviewResults,
} from "@/hooks/use-openreview-results";
import { useReviewSearch } from "@/hooks/use-review-search";
import { cn } from "@/lib/core/utils";
import {
	matchesReviewFilter,
	NO_REVIEW_FILTER,
	paperForum,
	type ReviewCandidate,
	reviewListing,
} from "@/lib/paper/openreview-discovery";
import { isRemoteVaultHandle } from "@/lib/vault/remote/remote-vault";

export function PlazaOpenReviewView({
	className,
	active = true,
}: {
	className?: string;
	active?: boolean;
}) {
	const vault = useVaultStore((s) => s.vaultPath);
	return (
		<div className={cn("flex h-full min-h-0 min-w-0 flex-col", className)}>
			<ReviewPage key={vault ?? ""} vault={vault} active={active} />
		</div>
	);
}

function ReviewPage({
	vault,
	active,
}: {
	vault: string | null;
	active: boolean;
}) {
	const { t } = useTranslation("sidebar", { keyPrefix: "openReviewDiscovery" });
	const [source, setSource] = useState<"library" | "recommended" | null>(null);
	const local = vault && !isRemoteVaultHandle(vault) ? vault : null;
	const hidden = useSettings((s) => s.plazaHiddenSources);
	const recommendationsVault = hidden.includes("arxiv-rec") ? null : local;
	const trending = !hidden.includes("huggingface");
	const available = !!recommendationsVault || trending;
	const search = useReviewSearch();
	const hasResults = !!search.items?.length;
	const landing = !hasResults && search.pending !== "replace";
	if (source) {
		return (
			<ReviewCollection
				title={t(source === "library" ? "localLibrary" : "recommended")}
				onBack={() => setSource(null)}
			>
				{source === "library" ? (
					local && (
						<OpenReviewLibrary
							vault={local}
							initialQuery={search.query.term}
							active={active}
						/>
					)
				) : available ? (
					<OpenReviewRecommendations
						key={`${!!recommendationsVault}:${trending}`}
						vault={recommendationsVault}
						trending={trending}
						active={active}
					/>
				) : (
					<p className="text-xs text-muted-foreground">{t("noSources")}</p>
				)}
			</ReviewCollection>
		);
	}
	return (
		<>
			<div
				className={cn(
					!landing
						? "shrink-0 border-b bg-(--surface-header) px-3 py-2"
						: "agentero-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-5 before:flex-[2] after:flex-[3]",
				)}
			>
				<div
					className={cn(
						"mx-auto w-full min-w-0 space-y-2",
						landing ? "@container/review-home max-w-xl" : "max-w-5xl",
					)}
				>
					{landing && (
						<h2 className="mb-6 flex items-center justify-center gap-[0.28em] text-[clamp(min(1.5rem,13cqi),8cqi,2.75rem)] leading-none tracking-[-0.045em] font-semibold">
							<OpenReviewIcon className="size-[0.94em] shrink-0" />
							OpenReview
						</h2>
					)}
					<OpenReviewSearch
						search={search}
						appearance={landing ? "landing" : "results"}
						active={active}
					/>
					<ReviewSearchFeedback search={search} />
					{landing && (
						<>
							<MoreReviewResults search={search} />
							<div className="mt-5 flex flex-wrap justify-center gap-2 @min-[22rem]/review-home:gap-3">
								{(["library", "recommended"] as const).map((option) => {
									const fromLibrary = option === "library";
									const Icon = fromLibrary ? Library : Sparkles;
									const unavailable = fromLibrary ? !local : !available;
									return (
										<Button
											key={option}
											type="button"
											variant="secondary"
											className="gap-1.5 px-3 text-xs disabled:pointer-events-auto disabled:cursor-not-allowed disabled:hover:bg-secondary disabled:active:bg-secondary disabled:active:scale-100 @max-[11rem]/review-home:w-full @max-[14rem]/review-home:px-2 @max-[14rem]/review-home:[&_svg]:hidden @min-[22rem]/review-home:h-9 @min-[22rem]/review-home:px-4 @min-[22rem]/review-home:text-sm"
											title={
												unavailable
													? t(fromLibrary ? "localOnly" : "noSources")
													: undefined
											}
											disabled={unavailable || search.busy}
											onClick={() => setSource(option)}
										>
											<Icon className="size-3.5" aria-hidden />
											{t(fromLibrary ? "localLibrary" : "recommended")}
										</Button>
									);
								})}
							</div>
						</>
					)}
				</div>
			</div>
			{hasResults && <Results vault={vault} search={search} active={active} />}
		</>
	);
}

function Results({
	search,
	vault,
	active,
}: {
	search: ReturnType<typeof useReviewSearch>;
	vault: string | null;
	active: boolean;
}) {
	const { t } = useTranslation("sidebar", { keyPrefix: "openReviewDiscovery" });
	const [limit, setLimit] = useState(REVIEW_PAGE_SIZE);
	const [filter, setFilter] = useState(NO_REVIEW_FILTER);
	const [target, setTarget] = useState<
		(ReviewTarget & { instance: number }) | null
	>(null);
	// Never restore a suspended or revoked preview when the tab returns.
	if (!active && target) setTarget(null);
	const library = useLibraryStore((s) => s.papers);
	const items = useMemo(
		() => search.items?.slice(0, limit) ?? [],
		[search.items, limit],
	);
	const urls = useMemo(() => items.map((item) => item.url), [items]);
	const owners = useMemo(() => {
		const map = new Map<string, (typeof library)[number]>();
		const visible = new Set(urls);
		if (vault && !isRemoteVaultHandle(vault)) {
			for (const paper of library) {
				const url = paperForum(paper);
				if (url && visible.has(url)) map.set(url, paper);
			}
		}
		return map;
	}, [library, urls, vault]);
	const renderImport = useReviewImports(vault);
	const checks = useOpenReviewResults(urls, owners, active && !target);
	const rows = items.map((item) => {
		const summary = checks.summaries.get(item.url);
		return {
			item:
				item.title === item.url && summary?.title
					? { ...item, title: summary.title, venue: summary.venue }
					: item,
			listing: {
				...reviewListing(item.url, summary ?? undefined, item.venue),
				problem:
					summary === null
						? ("notPublic" as const)
						: checks.error?.url === item.url
							? checks.error.reason
							: undefined,
			},
		};
	});
	const shown = rows.filter((row) => matchesReviewFilter(row.listing, filter));
	const remaining = (search.items?.length ?? 0) - items.length;
	const blocked = items.find((item) => item.url === checks.error?.url);
	function preview(item: ReviewCandidate) {
		setTarget((prior) => ({
			instance: (prior?.instance ?? 0) + 1,
			url: item.url,
			hints: { ...item, publication: item.venue },
			paper: owners.get(item.url),
		}));
	}
	return (
		<>
			<div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2 text-xs text-muted-foreground">
				<OpenReviewFilters
					onlyLinked
					rows={rows.map((row) => row.listing)}
					filter={filter}
					onChange={setFilter}
				/>
				<span className="ml-auto tabular-nums" role="status">
					{t("checkedCount", {
						checked: checks.summaries.size,
						total: items.length,
					})}
				</span>
				{checks.pending && (
					<Button
						size="xs"
						type="button"
						variant="ghost"
						className="openreview-action"
						onClick={checks.pause}
					>
						{t("pause")}
					</Button>
				)}
				{checks.paused && (
					<Button
						size="xs"
						type="button"
						variant="outline"
						onClick={checks.resume}
					>
						{t("resume")}
					</Button>
				)}
			</div>
			{blocked && checks.error && (
				<div
					className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-4 py-2 text-xs"
					role="status"
				>
					{t(
						checks.error.reason === "rateLimited"
							? "batchRateLimited"
							: checks.error.reason === "notPublic"
								? "noPublic"
								: checks.error.reason === "failed"
									? "checkFailed"
									: "batchAccess",
					)}
					<Button
						type="button"
						variant="outline"
						size="xs"
						aria-haspopup="dialog"
						onClick={() => preview(blocked)}
					>
						{t("preview")}
					</Button>
				</div>
			)}
			<div className="agentero-scroll min-h-0 flex-1 overflow-y-auto px-4 py-3">
				<div className="mx-auto grid max-w-5xl gap-3">
					{shown.map(({ item, listing }) => (
						<article
							key={item.url}
							className="flex min-w-0 flex-col gap-2 rounded-(--radius-card) border bg-card p-4"
						>
							<div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
								<span className="min-w-0 flex-1 truncate font-medium">
									{item.venue || "OpenReview"}
								</span>
								{checks.pending === item.url && (
									<Loader2 className="size-3.5 animate-spin" aria-hidden />
								)}
								<OpenReviewBadge
									listing={listing}
									onClick={() => preview(item)}
								/>
							</div>
							<h2>
								<button
									type="button"
									className="openreview-action -mx-1 rounded-md px-1 text-left text-sm font-semibold break-words transition-colors duration-(--motion-duration-micro) hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
									aria-haspopup="dialog"
									onClick={() => preview(item)}
								>
									<PaperTitle text={item.title} title="" />
								</button>
							</h2>
							<p
								className="line-clamp-2 text-xs leading-relaxed text-muted-foreground"
								title={item.authors.join(", ")}
							>
								{item.authors.join(", ") || t("noAuthors")}
							</p>
							<div className="flex flex-wrap items-center gap-2">
								<Button
									size="xs"
									variant="secondary"
									type="button"
									aria-haspopup="dialog"
									onClick={() => preview(item)}
								>
									{t("preview")}
								</Button>
								{listing.summary && renderImport(item, owners.has(item.url))}
							</div>
						</article>
					))}
					{!shown.length && (
						<div className="flex flex-col items-center gap-2 p-6 text-sm text-muted-foreground">
							{t("noMatches")}
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() => setFilter(NO_REVIEW_FILTER)}
							>
								{t("clearResults")}
							</Button>
						</div>
					)}
					{remaining > 0 ? (
						<Button
							type="button"
							size="sm"
							variant="outline"
							disabled={!!checks.pending}
							onClick={() => setLimit((n) => n + REVIEW_PAGE_SIZE)}
						>
							{t("checkNext", { count: Math.min(remaining, REVIEW_PAGE_SIZE) })}
						</Button>
					) : (
						<MoreReviewResults search={search} />
					)}
				</div>
			</div>
			{target && active && (
				<OpenReviewDialog
					key={target.instance}
					target={{
						...target,
						preview: target.url ? checks.preview(target.url) : undefined,
					}}
					vaultPath={vault}
					onClose={() => setTarget(null)}
					onSummary={checks.remember}
					renderImport={renderImport}
				/>
			)}
		</>
	);
}
