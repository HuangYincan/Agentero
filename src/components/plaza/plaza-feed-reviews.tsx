import { X } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { OpenReviewBadge } from "@/components/paper/openreview-badge";
import {
	OpenReviewDialog,
	type ReviewTarget,
} from "@/components/paper/openreview-discovery";
import { useReviewImports } from "@/components/plaza/plaza-openreview-import";
import { Button } from "@/components/ui/button";
import { useLibraryStore, useVaultStore } from "@/hooks/use-app-stores";
import { useOpenReviewIndex } from "@/hooks/use-openreview-index";
import { matchesVault } from "@/lib/core/path";

import {
	paperForum,
	type ReviewCandidate,
	type ReviewProblem,
	type ReviewSummary,
	reviewListing,
} from "@/lib/paper/openreview-discovery";
import type { PaperMetadata } from "@/lib/paper/types";
import { bareArxivId } from "@/lib/plaza/imported";
import { isRemoteVaultHandle } from "@/lib/vault/remote/remote-vault";

type Card =
	| ReviewCandidate
	| {
			arxivId: string;
			title: string;
			authors?: string[];
			publishedAt?: string | null;
			publishedDate?: string | null;
	  };
type Selection = {
	url: string;
	summary?: ReviewSummary;
	problem?: ReviewProblem;
};
type Preview = {
	id: string;
	target: ReviewTarget;
	ambiguous: boolean;
	instance: number;
};

export type FeedReview = {
	label: string;
	open: () => void;
	badge: ReactNode;
};

export function usePlazaFeedReviews<T extends Card>(
	papers: readonly T[],
	active: boolean,
) {
	const { t } = useTranslation("sidebar");
	const vault = useVaultStore((s) => s.vaultPath);
	const library = useLibraryStore((s) => s.papers);
	const local = vault && !isRemoteVaultHandle(vault) ? vault : null;
	const renderImport = useReviewImports(local);
	const [preview, setPreview] = useState<Preview | null>(null);
	const [selected, setSelected] = useState(() => new Map<string, Selection>());
	const [current, setCurrent] = useState<ReviewSummary>();
	const [scope, setScope] = useState(vault);
	// Switching back to a feed must not silently repeat a user-initiated lookup.
	if (!active && preview) setPreview(null);
	if ((scope || vault) && !matchesVault(scope, vault)) {
		setScope(vault);
		setPreview(null);
		setSelected(new Map());
		setCurrent(undefined);
	}
	// Follow the plaza importer's version-insensitive arXiv identity.
	// Never pick a target for a write when a library has several copies.
	const owners = useMemo(() => {
		const result = new Map<string, PaperMetadata | null>();
		if (!local) return result;
		const byForum = papers.some((item) => !("arxivId" in item));
		const ids = new Set(
			papers.map((item) =>
				"arxivId" in item ? bareArxivId(item.arxivId) : item.url,
			),
		);
		for (const paper of library) {
			const id = byForum
				? paperForum(paper)
				: (bareArxivId(paper.arxiv_id ?? "") ??
					bareArxivId(paper.path.split(/[/\\]/).pop() ?? ""));
			if (id && ids.has(id)) result.set(id, result.has(id) ? null : paper);
		}
		return result;
	}, [library, local, papers]);
	const matched = useMemo(
		() => [...owners.values()].filter((p) => p !== null),
		[owners],
	);
	const index = useOpenReviewIndex(local, matched);

	function forCard(item: T): FeedReview {
		const direct = !("arxivId" in item);
		const id = direct ? item.url : item.arxivId;
		const paper = owners.get(direct ? id : (bareArxivId(id) ?? id));
		const transient = selected.get(id);
		const year = direct
			? null
			: Number((item.publishedAt ?? item.publishedDate)?.slice(0, 4)) || null;
		const listing = (paper && index.get(paper.path)) || {
			...reviewListing(
				direct ? item.url : (transient?.url ?? null),
				transient?.summary,
				direct ? item.venue : null,
				year,
			),
			problem: transient?.problem,
		};

		function open() {
			setCurrent(undefined);
			setPreview((prior) => ({
				instance: (prior?.instance ?? 0) + 1,
				id,
				ambiguous: paper === null,
				target: {
					// Only the public feed title is submitted. Local publication
					// metadata helps distinguish resubmissions on this device.
					hints: {
						title: item.title,
						authors: item.authors?.length
							? item.authors
							: (paper?.authors ?? []),
						publication: direct ? item.venue : paper?.publication,
						year: paper?.year,
					},
					matchOnOpen: !direct,
					paper: paper ?? undefined,
					url: direct ? item.url : listing.url,
					candidates: listing.candidates,
				},
			}));
		}
		return {
			open,
			label:
				listing.url || listing.candidates?.length
					? `${t("paperInfo.openreview")} · ${t("paperInfo.reviews.show")}`
					: t("openReviewDiscovery.find"),
			badge:
				listing.summary ||
				listing.problem ||
				listing.candidates?.length ||
				(!paper && transient) ? (
					<div className="flex min-w-0 items-center gap-1">
						<OpenReviewBadge listing={listing} onClick={open} />
						{!paper && selected.has(id) && (
							<Button
								type="button"
								size="icon-xs"
								variant="ghost"
								className="openreview-action"
								aria-label={t("openReviewDiscovery.removeOnCard")}
								title={t("openReviewDiscovery.removeOnCard")}
								onClick={() => {
									setSelected((prev) => {
										const next = new Map(prev);
										next.delete(id);
										return next;
									});
								}}
							>
								<X aria-hidden />
							</Button>
						)}
					</div>
				) : null,
		};
	}
	return {
		forCard,
		dialog: preview && active && (
			<OpenReviewDialog
				key={preview.instance}
				target={preview.target}
				vaultPath={local}
				onClose={() => setPreview(null)}
				onSummary={(url, summary, _, problem) => {
					setCurrent(summary);
					if (preview.target.url === url && !preview.target.paper)
						setSelected((prev) =>
							new Map(prev).set(preview.id, { url, summary, problem }),
						);
				}}
				renderImport={(item) => (
					<>
						{preview.ambiguous ? (
							<span className="text-xs text-muted-foreground">
								{t("openReviewDiscovery.ambiguous")}
							</span>
						) : (
							<>
								{!preview.target.url && (
									<Button
										size="xs"
										type="button"
										disabled={current?.url !== item.url}
										title={t("openReviewDiscovery.cardHint")}
										onClick={() => {
											setSelected((prev) =>
												new Map(prev).set(preview.id, {
													url: item.url,
													summary: current,
												}),
											);
											setPreview(null);
										}}
									>
										{t("openReviewDiscovery.showOnCard")}
									</Button>
								)}
								{renderImport(item)}
							</>
						)}
					</>
				)}
			/>
		),
	};
}
