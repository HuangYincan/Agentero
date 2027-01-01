import { ArrowLeft, Link2 } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { OpenReviewIcon } from "@/components/icons/paper-service-icons";
import { OpenReviewPicker } from "@/components/paper/openreview-picker";
import { PaperTitle } from "@/components/paper/paper-title";
import {
	OpenReviewPanel,
	useOpenReview,
} from "@/components/sidebar/openreview-panel";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import type { OpenReviewResult } from "@/generated/bindings";
import { useOverlayRegistration } from "@/hooks/use-overlay-registration";
import {
	paperForum,
	type ReviewCandidate,
	type ReviewHints,
	type ReviewSummary,
	sameReviewTitle,
} from "@/lib/paper/openreview-discovery";
import { publishPaperReviews } from "@/lib/paper/openreview-index";
import type { ReviewListener } from "@/lib/paper/openreview-reader";
import type { PaperMetadata } from "@/lib/paper/types";
import type { ApiError } from "@/lib/platform/ipc";
import { notifyError, notifySuccess } from "@/lib/platform/notify";
import { supportsSidebarBrowser } from "@/lib/web-view/sidebar-browser-url";
import { linkPaperToOpenReview } from "@/lib/workspace/papers/actions";
import { canOpenSidebarTab } from "@/lib/workspace/sidebar-tabs";

export type ReviewTarget = {
	hints: ReviewHints;
	paper?: PaperMetadata;
	url: string | null;
	candidates?: ReviewCandidate[];
	matchOnOpen?: boolean;
	preview?: OpenReviewResult;
};

type Props = {
	target: ReviewTarget;
	vaultPath: string | null;
	onClose: () => void;
	onSummary?: (url: string, ...result: Parameters<ReviewListener>) => void;
	renderImport?: (candidate: ReviewCandidate) => ReactNode;
};

export function OpenReviewDialog({
	target,
	vaultPath,
	onClose,
	onSummary,
	renderImport,
}: Props) {
	const { t } = useTranslation("sidebar", { keyPrefix: "openReviewDiscovery" });
	const { hints, paper } = target;
	const returnFocus = useRef<HTMLButtonElement | null>(null);
	const [choice, setChoice] = useState<ReviewCandidate | null>(null);
	const url = target.url ?? choice?.url ?? null;
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<"paperChanged" | "linkError" | null>(null);
	const [verified, setVerified] = useState<ReviewSummary>();
	const close = () => {
		if (!saving) onClose();
	};
	// Keep the blocked request and its window-scoped verification listener
	// above the modal. The browser needs the overlay gone to accept input.
	const fromLibrary =
		paper && (choice || paperForum(paper) === url) ? paper : null;
	const { current, load } = useOpenReview(
		url,
		vaultPath,
		fromLibrary,
		target.preview,
		(summary, snapshot, problem) => {
			setVerified(summary);
			if (url) onSummary?.(url, summary, snapshot, problem);
		},
	);
	const [waiting, setWaiting] = useState<typeof current>(null);
	const suspended = !!waiting && waiting === current;
	useOverlayRegistration("openreview-discovery", !suspended, close);

	async function confirm() {
		if (
			!paper ||
			!vaultPath ||
			!choice ||
			saving ||
			verified?.url !== choice.url
		)
			return;
		setSaving(true);
		setError(null);
		try {
			const updated = await linkPaperToOpenReview(vaultPath, paper, choice.url);
			if (!updated) return;
			publishPaperReviews(vaultPath, updated, { summary: verified });
			notifySuccess(t("linkedSuccess"));
			onClose();
		} catch (e) {
			const problem =
				(e as ApiError)?.code === "openreview_paper_changed"
					? "paperChanged"
					: "linkError";
			setError(problem);
			notifyError(t(problem));
		} finally {
			setSaving(false);
		}
	}

	return (
		<Dialog
			open={!suspended}
			onOpenChange={(open) => {
				if (!open) close();
			}}
		>
			<DialogContent
				onOpenAutoFocus={() => {
					// The dialog is shared by many cards, without a single DialogTrigger.
					const button = document.activeElement;
					if (
						button instanceof HTMLButtonElement &&
						button.getAttribute("aria-haspopup") === "dialog"
					) {
						returnFocus.current = button;
					}
				}}
				onCloseAutoFocus={(event) => {
					const button = returnFocus.current;
					if (!button?.isConnected || document.activeElement !== document.body)
						return;
					event.preventDefault();
					button.focus({ preventScroll: true });
				}}
				className="flex! max-h-[86vh] min-h-0 flex-col gap-3 overflow-hidden bg-popover sm:max-w-2xl"
				onClick={(event) => {
					// Let the existing viewer or chat receive focus after navigation.
					if (
						event.target instanceof Element &&
						(event.target.closest("[data-review-chat], [data-review-open]") ||
							(event.defaultPrevented && event.target.closest("a[href]")))
					) {
						returnFocus.current = null;
						if (
							(current?.status === "verification" ||
								current?.status === "accessRequired") &&
							!event.metaKey &&
							!event.ctrlKey &&
							supportsSidebarBrowser() &&
							canOpenSidebarTab()
						) {
							setWaiting(current);
						} else close();
					}
				}}
			>
				<DialogHeader className="shrink-0 pr-6">
					<DialogTitle className="flex items-center gap-2 text-sm">
						<OpenReviewIcon className="size-4" />
						{t(url ? "reviewDialog" : "find")}
					</DialogTitle>
					<DialogDescription
						className="line-clamp-2 text-left"
						title={hints.title}
					>
						<PaperTitle text={hints.title} title="" />
					</DialogDescription>
				</DialogHeader>
				{!target.url && (
					<div className={choice ? "hidden" : "flex min-h-0 flex-col"}>
						<OpenReviewPicker
							hints={hints}
							initial={target.candidates}
							matchOnOpen={target.matchOnOpen}
							onSelect={(item) => {
								setVerified(undefined);
								setChoice(item);
							}}
						/>
					</div>
				)}
				{url && (
					<div className="flex h-[56vh] min-h-0 flex-col">
						<ReviewPreview
							key={url}
							current={current}
							load={load}
							choice={choice}
							paperTitle={hints.title}
						/>
					</div>
				)}
				{error && (
					<p role="alert" className="text-xs text-destructive">
						{t(error)}
					</p>
				)}
				{url && (choice || renderImport) && (
					<DialogFooter className="shrink-0 gap-2">
						{choice && (
							<Button
								type="button"
								size="sm"
								variant="outline"
								className="sm:mr-auto"
								disabled={saving}
								onClick={() => {
									setChoice(null);
									setError(null);
								}}
							>
								<ArrowLeft aria-hidden />
								{t("chooseOther")}
							</Button>
						)}
						{choice && paper && vaultPath && (
							<Button
								type="button"
								size="sm"
								disabled={saving || verified?.url !== choice.url}
								onClick={() => void confirm()}
							>
								<Link2 aria-hidden />
								{t(saving ? "linking" : "link")}
							</Button>
						)}
						{!paper &&
							verified?.url === url &&
							renderImport?.(
								choice ?? {
									url,
									title: hints.title,
									authors: hints.authors,
									venue: hints.publication ?? null,
								},
							)}
					</DialogFooter>
				)}
			</DialogContent>
		</Dialog>
	);
}

function ReviewPreview({
	current,
	load,
	choice,
	paperTitle,
}: Pick<ReturnType<typeof useOpenReview>, "current" | "load"> & {
	choice: ReviewCandidate | null;
	paperTitle: string;
}) {
	const { t } = useTranslation("sidebar", { keyPrefix: "openReviewDiscovery" });
	const started = useRef(false);
	const start = useEffectEvent(() => {
		if (!current) void load();
	});
	useEffect(() => {
		if (started.current) return;
		started.current = true;
		start();
	}, []);
	const forum = current?.status === "ready" ? current.forum : null;
	const title = forum?.title || choice?.title;
	const details = [!forum?.venue && choice?.venue, choice?.authors.join(", ")]
		.filter(Boolean)
		.join(" · ");
	return (
		<>
			{choice && title && !sameReviewTitle(title, paperTitle) && (
				<div className="mb-2 space-y-1 rounded-lg bg-muted/60 px-3 py-2 text-xs">
					<p className="font-medium text-muted-foreground">
						{t("sourceLabel")}
					</p>
					<p className="line-clamp-2 font-medium break-words">
						<PaperTitle text={title} title="" />
					</p>
				</div>
			)}
			{details && (
				<p
					className="mb-2 line-clamp-2 shrink-0 text-xs text-muted-foreground"
					title={details}
				>
					{details}
				</p>
			)}
			{current && <OpenReviewPanel state={current} load={load} />}
		</>
	);
}
