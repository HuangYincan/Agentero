import { X } from "lucide-react";
import {
	createContext,
	useCallback,
	useContext,
	useMemo,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { OpenReviewBadge } from "@/components/paper/openreview-badge";
import { OpenReviewDialog } from "@/components/paper/openreview-discovery";
import { ReviewFilterFields } from "@/components/paper/openreview-filters";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { useOpenReviewIndex } from "@/hooks/use-openreview-index";
import { useOverlayRegistration } from "@/hooks/use-overlay-registration";
import { matchesVault } from "@/lib/core/path";
import { setEditMetaDraft } from "@/lib/paper/library-store";
import {
	canCheckOpenReview,
	checkPaperReviews,
} from "@/lib/paper/openreview-backfill";
import {
	filteringReviews,
	matchesReviewFilter,
	NO_REVIEW_FILTER,
	paperForum,
	type ReviewFilter,
	type ReviewListing,
} from "@/lib/paper/openreview-discovery";
import type { PaperMetadata } from "@/lib/paper/types";
import { notifyInfo } from "@/lib/platform/notify";
import { isRemoteVaultHandle } from "@/lib/vault/remote/remote-vault";

type Context = {
	listings: ReadonlyMap<string, ReviewListing>;
	open: (paper: PaperMetadata) => void;
};
export const LibraryReviews = createContext<Context | null>(null);

export function LibraryReviewBadge({
	paper,
	card = false,
}: {
	paper: PaperMetadata;
	card?: boolean;
}) {
	const reviews = useContext(LibraryReviews);
	const listing = reviews?.listings.get(paper.path);
	if (!reviews || !listing) return null;
	if (!listing.url && !listing.candidates?.length && !listing.problem)
		return null;
	return (
		<OpenReviewBadge
			compact={!card}
			listing={listing}
			onClick={() => reviews.open(paper)}
			className={card ? "mt-1" : "max-w-[48%]"}
		/>
	);
}

type Batch = {
	vaultPath: string;
	papers: PaperMetadata[];
	selection: boolean;
};

function ConfirmReviewLookup({
	batch,
	close,
}: {
	batch: Batch;
	close: () => void;
}) {
	const { t } = useTranslation(["sidebar", "common"]);
	useOverlayRegistration("library-review-lookup", true, close);
	const { vaultPath, papers, selection } = batch;
	const unlinked = papers.filter((paper) => !paperForum(paper)).length;
	return (
		<AlertDialog
			open
			onOpenChange={(open) => {
				if (!open) close();
			}}
		>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>
						{t(
							selection
								? "openReviewDiscovery.checkSelection"
								: "openReviewDiscovery.checkScope",
							{ count: papers.length },
						)}
					</AlertDialogTitle>
					<AlertDialogDescription>
						{t(
							unlinked
								? "openReviewDiscovery.batchHint"
								: "openReviewDiscovery.batchLinked",
							{ count: unlinked },
						)}
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>{t("common:cancel")}</AlertDialogCancel>
					<AlertDialogAction
						onClick={() => void checkPaperReviews(vaultPath, papers)}
					>
						{t("openReviewDiscovery.check")}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

function ReviewFilterDialog({
	listings,
	filter,
	onApply,
	close,
}: {
	listings: ReadonlyMap<string, ReviewListing>;
	filter: ReviewFilter;
	onApply: (filter: ReviewFilter) => void;
	close: () => void;
}) {
	const { t } = useTranslation("sidebar", { keyPrefix: "openReviewDiscovery" });
	const [draft, setDraft] = useState(filter);
	useOverlayRegistration("library-review-filter", true, close);
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) close();
			}}
		>
			<DialogContent
				aria-describedby={undefined}
				className="max-h-[85vh] overflow-y-auto"
			>
				<DialogHeader>
					<DialogTitle>{t("filter")}</DialogTitle>
				</DialogHeader>
				<ReviewFilterFields
					rows={[...listings.values()]}
					filter={draft}
					onChange={setDraft}
				/>
				<DialogFooter>
					<Button
						type="button"
						variant="ghost"
						className="openreview-action"
						disabled={!filteringReviews(draft)}
						onClick={() => setDraft(NO_REVIEW_FILTER)}
					>
						{t("clear")}
					</Button>
					<Button type="button" onClick={() => onApply(draft)}>
						{t("apply")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function ActiveReviewFilter({
	filter,
	onClear,
}: {
	filter: ReviewFilter;
	onClear: () => void;
}) {
	const { t } = useTranslation("sidebar", { keyPrefix: "openReviewDiscovery" });
	const summary = [
		filter.status !== "all" && t(filter.status),
		filter.venue,
		filter.year,
		filter.outcome !== "all" && t(filter.outcome),
	]
		.filter(Boolean)
		.join(" · ");
	const label = t("clearReviewFilter", { summary });
	return (
		<Button
			type="button"
			size="xs"
			variant="secondary"
			className="min-w-0 max-w-48"
			title={label}
			aria-label={label}
			onClick={onClear}
		>
			<span className="truncate">{summary}</span>
			<X aria-hidden />
		</Button>
	);
}

export function useLibraryReviews(
	vaultPath: string | null,
	papers: PaperMetadata[],
) {
	const local = vaultPath && !isRemoteVaultHandle(vaultPath) ? vaultPath : null;
	const { t } = useTranslation("sidebar");
	const listings = useOpenReviewIndex(local, papers);
	const [batch, setBatch] = useState<Batch | null>(null);
	function check(targets: PaperMetadata[], selection: boolean) {
		if (!local) return;
		const eligible = targets.filter(canCheckOpenReview);
		if (!eligible.length) {
			notifyInfo(t("openReviewDiscovery.noEligible"));
			return;
		}
		setBatch({ vaultPath: local, papers: eligible, selection });
	}
	const [state, setState] = useState<{
		vault: string | null;
		filter: ReviewFilter;
	}>({ vault: local, filter: NO_REVIEW_FILTER });
	const filter = matchesVault(local, state.vault)
		? state.filter
		: NO_REVIEW_FILTER;
	const [target, setTarget] = useState<{
		vault: string;
		paper: PaperMetadata;
		instance: number;
	} | null>(null);
	const open = useCallback(
		(paper: PaperMetadata) => {
			if (!local) return;
			if (!listings.get(paper.path)?.url && paper.openreview_url?.trim()) {
				setEditMetaDraft(paper);
				return;
			}
			// Reopening the same paper explicitly cancels any suspended preview.
			setTarget((prior) => ({
				vault: local,
				paper,
				instance: (prior?.instance ?? 0) + 1,
			}));
		},
		[local, listings],
	);
	const context = useMemo(
		() => (local ? { listings, open } : null),
		[local, listings, open],
	);
	const active = !!local && filteringReviews(filter);
	const matches = useCallback(
		(paper: PaperMetadata) => {
			const row = listings.get(paper.path);
			return !!row && matchesReviewFilter(row, filter);
		},
		[filter, listings],
	);
	const [filterVault, setFilterVault] = useState<string | null>(null);
	const showFilters = local ? () => setFilterVault(local) : undefined;
	function apply(filter: ReviewFilter) {
		setState({ vault: local, filter });
		setFilterVault(null);
	}
	const listing = target && listings.get(target.paper.path);
	return {
		context,
		active,
		matches,
		open,
		check,
		confirmation: batch && matchesVault(local, batch.vaultPath) && (
			<ConfirmReviewLookup batch={batch} close={() => setBatch(null)} />
		),
		showFilters,
		activeFilter: active && (
			<ActiveReviewFilter
				filter={filter}
				onClear={() => apply(NO_REVIEW_FILTER)}
			/>
		),
		filters: local && matchesVault(local, filterVault) && (
			<ReviewFilterDialog
				listings={listings}
				filter={filter}
				onApply={apply}
				close={() => setFilterVault(null)}
			/>
		),
		dialog: target && matchesVault(local, target.vault) && listing && (
			<OpenReviewDialog
				key={target.instance}
				target={{
					paper: target.paper,
					hints: target.paper,
					url: listing.url,
					candidates: listing.candidates,
					matchOnOpen: canCheckOpenReview(target.paper),
				}}
				vaultPath={local}
				onClose={() => setTarget(null)}
			/>
		),
	};
}
