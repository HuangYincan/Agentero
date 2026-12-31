import {
	createContext,
	useCallback,
	useContext,
	useMemo,
	useState,
} from "react";
import { OpenReviewBadge } from "@/components/paper/openreview-badge";
import { OpenReviewDialog } from "@/components/paper/openreview-discovery";
import { useOpenReviewIndex } from "@/hooks/use-openreview-index";
import { matchesVault } from "@/lib/core/path";
import { setEditMetaDraft } from "@/lib/paper/library-store";
import { canCheckOpenReview } from "@/lib/paper/openreview-backfill";
import type { ReviewListing } from "@/lib/paper/openreview-discovery";
import type { PaperMetadata } from "@/lib/paper/types";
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

export function useLibraryReviews(
	vaultPath: string | null,
	papers: PaperMetadata[],
) {
	const local = vaultPath && !isRemoteVaultHandle(vaultPath) ? vaultPath : null;
	const listings = useOpenReviewIndex(local, papers);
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
	const listing = target && listings.get(target.paper.path);
	return {
		context,
		open,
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
