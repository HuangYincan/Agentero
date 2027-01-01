import { ArrowLeft, ChevronRight, Loader2, Search } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLibraryReviews } from "@/components/library/library-openreview";
import {
	buildPaperRow,
	comparePaperRows,
} from "@/components/library/library-row-utils";
import { OpenReviewBadge } from "@/components/paper/openreview-badge";
import { PaperTitle } from "@/components/paper/paper-title";
import { Button } from "@/components/ui/button";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
} from "@/components/ui/input-group";
import { useLibraryStore } from "@/hooks/use-app-stores";
import { canCheckOpenReview } from "@/lib/paper/openreview-backfill";
import type { PaperMetadata } from "@/lib/paper/types";

export function ReviewCollection({
	title,
	onBack,
	children,
}: {
	title: string;
	onBack: () => void;
	children: ReactNode;
}) {
	const { t } = useTranslation("sidebar", { keyPrefix: "openReviewDiscovery" });
	return (
		<>
			<header className="flex shrink-0 items-center gap-2 border-b bg-(--surface-header) px-3 py-2">
				<Button
					type="button"
					size="icon-sm"
					variant="ghost"
					className="openreview-action"
					aria-label={t("backHome")}
					title={t("backHome")}
					onClick={onBack}
				>
					<ArrowLeft aria-hidden />
				</Button>
				<h2 className="truncate text-sm font-medium">{title}</h2>
			</header>
			<div className="agentero-scroll min-h-0 flex-1 overflow-y-auto">
				<div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-3 p-4">
					{children}
				</div>
			</div>
		</>
	);
}

export function ReviewPaperRow({
	title,
	details,
	onOpen,
	badge,
	label,
}: {
	title: string;
	details: string;
	onOpen: () => void;
	badge?: ReactNode;
	label: string;
}) {
	return (
		<li className="min-w-0 py-1">
			<button
				type="button"
				aria-haspopup="dialog"
				title={label}
				onClick={onOpen}
				className="group flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-2.5 openreview-action text-left transition-colors duration-(--motion-duration-micro) focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
			>
				<span className="flex min-w-0 flex-1 flex-col gap-1">
					<span className="line-clamp-2 break-words text-sm font-medium leading-snug">
						<PaperTitle text={title} title="" />
					</span>
					{details && (
						<span className="truncate text-xs text-muted-foreground">
							{details}
						</span>
					)}
				</span>
				<ChevronRight
					className="size-4 shrink-0 text-muted-foreground"
					aria-hidden
				/>
			</button>
			{badge && <div className="flex min-w-0 px-1 pb-1">{badge}</div>}
		</li>
	);
}

const PAGE_SIZE = 30;
export function OpenReviewLibrary({
	vault,
	initialQuery,
	active,
}: {
	vault: string;
	initialQuery: string;
	active: boolean;
}) {
	const { t } = useTranslation("sidebar", { keyPrefix: "openReviewDiscovery" });
	const library = useLibraryStore((s) => s.papers);
	const loading = useLibraryStore((s) => s.loading);
	const [query, setQuery] = useState(initialQuery);
	const [limit, setLimit] = useState(PAGE_SIZE);
	const rows = useMemo(
		() =>
			library
				.filter(canCheckOpenReview)
				.map(buildPaperRow)
				.sort((a, b) => comparePaperRows(a, b, "addedAt", "desc")),
		[library],
	);
	const matches = useMemo(() => {
		const text = query.trim().toLocaleLowerCase();
		return text ? rows.filter((row) => row.searchText.includes(text)) : rows;
	}, [rows, query]);
	// Read cached summaries only for the rows on screen. Opening the list never looks up titles.
	const papers = useMemo(
		() => matches.slice(0, limit).map((row) => row.paper),
		[matches, limit],
	);
	// Preserve the local filter and page size when leaving this tab. Unmount
	// the picker so returning cannot reopen a dialog or repeat a lookup.
	if (!active) return null;
	return (
		<>
			<InputGroup className="h-9 bg-card">
				<InputGroupAddon>
					<Search className="size-4" aria-hidden />
				</InputGroupAddon>
				<InputGroupInput
					type="search"
					aria-label={t("librarySearch")}
					placeholder={t("librarySearch")}
					value={query}
					onChange={(e) => {
						setQuery(e.target.value);
						setLimit(PAGE_SIZE);
					}}
				/>
			</InputGroup>
			{papers.length > 0 ? (
				<>
					<p className="px-2 text-xs text-muted-foreground">
						{t("libraryLookupHint")}
					</p>
					<LibraryPaperList vault={vault} papers={papers} />
					{matches.length > limit && (
						<Button
							type="button"
							variant="ghost"
							size="sm"
							className="openreview-action"
							onClick={() => setLimit((n) => n + PAGE_SIZE)}
						>
							{t("loadMore")}
						</Button>
					)}
				</>
			) : (
				<div
					role="status"
					className="flex justify-center px-2 py-6 text-center text-sm text-muted-foreground"
				>
					{loading ? (
						<Loader2
							className="size-4 animate-spin"
							aria-label={t("searchBusy")}
						/>
					) : (
						t(rows.length ? "libraryNoMatch" : "libraryEmpty")
					)}
				</div>
			)}
		</>
	);
}

function LibraryPaperList({
	vault,
	papers,
}: {
	vault: string;
	papers: PaperMetadata[];
}) {
	const { t } = useTranslation("sidebar", { keyPrefix: "openReviewDiscovery" });
	const reviews = useLibraryReviews(vault, papers);
	return (
		<>
			<ul className="min-w-0 divide-y">
				{papers.map((paper) => {
					const listing = reviews.context?.listings.get(paper.path);
					const open = () => reviews.open(paper);
					return (
						<ReviewPaperRow
							key={paper.path}
							title={paper.title || paper.id}
							details={[
								paper.publication,
								paper.publication?.includes(String(paper.year))
									? null
									: paper.year,
								paper.authors.slice(0, 3).join(", "),
							]
								.filter(Boolean)
								.join(" · ")}
							onOpen={open}
							label={t(listing?.url ? "preview" : "find")}
							badge={
								listing &&
								(listing.url ||
									listing.candidates?.length ||
									listing.problem) ? (
									<OpenReviewBadge listing={listing} onClick={open} />
								) : null
							}
						/>
					);
				})}
			</ul>
			{reviews.dialog}
		</>
	);
}
