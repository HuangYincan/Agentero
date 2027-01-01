import { ExternalLink, FolderOpen, RefreshCw } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { openReviewInSidebar } from "@/components/sidebar/openreview-link";
import { OpenReviewRow } from "@/components/sidebar/openreview-row";
import { Button } from "@/components/ui/button";
import {
	commands,
	events,
	type OpenReviewAction,
	type OpenReviewForum,
	type OpenReviewResult,
} from "@/generated/bindings";
import { useTauriEvent } from "@/hooks/use-tauri-event";
import type { PaperMetadata } from "@/lib/paper";
import { openReviewThreads } from "@/lib/paper/openreview";
import { type ApiError, callCommand } from "@/lib/platform/ipc";
import { notifyError } from "@/lib/platform/notify";
import { isRemoteVaultHandle } from "@/lib/vault/remote/remote-vault";
import { supportsSidebarBrowser } from "@/lib/web-view/sidebar-browser-url";
import { revealFilePath } from "@/lib/workspace/file-path-actions";

type ReviewState = { url: string; paperKey: string } & (
	| { status: "loading" }
	| {
			verificationAtStart: number;
			status:
				| "verification"
				| "accessRequired"
				| "notPublic"
				| "rateLimited"
				| "failed";
	  }
	| ({
			status: "ready";
			revision: number;
			refreshing?: boolean;
			refreshError?: "failed" | "rateLimited";
	  } & OpenReviewResult)
);

function reviewFailure(error: unknown) {
	switch ((error as ApiError)?.code) {
		case "openreview_verification_required":
			return "verification";
		case "openreview_access_required":
			return "accessRequired";
		case "openreview_not_public":
			return "notPublic";
		case "openreview_rate_limited":
			return "rateLimited";
		default:
			return "failed";
	}
}

export function useOpenReview(
	url: string | null,
	vaultPath: string | null,
	meta: PaperMetadata | null,
) {
	// Two papers can share a forum, including across vaults. Never use a
	// logical paper ID as a filesystem path.
	const paperKey = `${vaultPath ?? ""}\0${meta?.path || meta?.id || ""}`;
	const { t } = useTranslation("sidebar", { keyPrefix: "paperInfo.reviews" });
	const [state, setState] = useState<ReviewState | null>(null);
	const [verification, setVerification] = useState(0);
	const current =
		state?.url === url && state.paperKey === paperKey ? state : null;

	// The browser can finish verification before an earlier request returns
	// its 403. Retry only a blocked request from before the new session.
	useTauriEvent(
		events.openreviewVerification,
		() => setVerification((v) => v + 1),
		{ scope: "window" },
	);
	const retry = useEffectEvent(() => void load());
	useEffect(() => {
		if (
			(current?.status === "verification" ||
				current?.status === "accessRequired") &&
			current.verificationAtStart < verification
		)
			retry();
	}, [current, verification]);

	useEffect(() => {
		setState((previous) =>
			previous?.url === url && previous.paperKey === paperKey ? previous : null,
		);
	}, [url, paperKey]);

	const reportFailure = useEffectEvent((state: ReviewState | null) => {
		if (state?.status === "failed") notifyError(t("failed"));
		if (state?.status === "ready" && state.refreshError) {
			notifyError(
				t(state.refreshError === "failed" ? "refreshFailed" : "rateLimited"),
			);
		}
	});
	useEffect(() => {
		reportFailure(current);
	}, [current]);

	// Fetch only on a user action. Ignore a late result after a switch, close
	// or reopen, even if the user has already returned to the same paper.
	async function load(action: OpenReviewAction = "open") {
		if (!url || current?.status === "loading") return;
		const last = current?.status === "ready" ? current : null;
		if (last?.refreshing) return;
		const pending: ReviewState = last
			? { ...last, refreshing: true, refreshError: undefined }
			: { url, paperKey, status: "loading" };
		setState(pending);
		let result: ReviewState;
		try {
			const snapshot = await callCommand(() =>
				commands.paperOpenreviewReviews(
					url,
					action,
					vaultPath && meta?.path && !isRemoteVaultHandle(vaultPath)
						? { vaultPath, path: meta.path }
						: null,
				),
			);
			result = {
				url,
				paperKey,
				status: "ready",
				revision: (last?.revision ?? 0) + 1,
				...snapshot,
			};
		} catch (error) {
			const status = reviewFailure(error);
			// Keep the expanded discussion after network errors, but never
			// keep using a snapshot after the server denies access.
			result =
				last && (status === "failed" || status === "rateLimited")
					? { ...last, refreshError: status }
					: { url, paperKey, status, verificationAtStart: verification };
		}
		setState((previous) => (previous === pending ? result : previous));
	}

	return { current, load, close: () => setState(null) };
}

function ReviewList({ forum }: { forum: OpenReviewForum }) {
	const { t } = useTranslation("sidebar", { keyPrefix: "paperInfo.reviews" });
	const threads = openReviewThreads(forum.notes);
	return (
		<div className="@container/reviews grid grid-cols-[minmax(0,1fr)_auto] divide-y pt-1">
			{!threads.some(({ note }) => note.kind === "review") && (
				<p className="col-span-full py-2 text-xs text-muted-foreground">
					{t("empty")}
				</p>
			)}
			{threads.map((thread) => (
				<OpenReviewRow key={thread.note.id} forum={forum} thread={thread} />
			))}
		</div>
	);
}

function ReviewTimestamp({ forum, cached, cachePath }: OpenReviewResult) {
	const { t, i18n } = useTranslation("sidebar", {
		keyPrefix: "paperInfo.reviews",
	});
	const time = new Date(forum.fetchedAt).toLocaleString(i18n.language, {
		month: "numeric",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
	const label = (
		<time dateTime={forum.fetchedAt}>
			{t(cached ? "cached" : "updated", { time })}
		</time>
	);
	return (
		<div className="flex items-center min-h-6 border-b pb-1 text-caption text-muted-foreground tabular-nums">
			{cachePath ? (
				<button
					type="button"
					className="openreview-action inline-flex h-6 items-center gap-1 rounded-md px-1 transition-colors duration-(--motion-duration-micro) hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
					title={t("showCache")}
					aria-label={t("showCache")}
					onClick={() =>
						void revealFilePath(cachePath).catch(() =>
							notifyError(i18n.t("sidebar:fileTree.revealFailed")),
						)
					}
				>
					<FolderOpen className="size-3" aria-hidden />
					{label}
				</button>
			) : (
				label
			)}
		</div>
	);
}

export function OpenReviewPanel({
	state,
	load,
}: {
	state: ReviewState;
	load: (action: OpenReviewAction) => Promise<void>;
}) {
	const { t } = useTranslation("sidebar", { keyPrefix: "paperInfo.reviews" });
	const { status, url } = state;
	return (
		<div className="flex min-h-0 flex-1 flex-col px-3 pb-2">
			<div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
				<a
					href={url}
					onClick={openReviewInSidebar}
					target="_blank"
					rel="noreferrer"
					title={t("forum")}
					className="openreview-action inline-flex h-6 min-w-0 items-center gap-1 rounded-md px-1 transition-colors duration-(--motion-duration-micro) hover:underline focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
				>
					<span className="truncate">
						{(status === "ready" && state.forum.venue) || "OpenReview"}
					</span>
					<ExternalLink className="size-3 shrink-0" aria-hidden />
				</a>
				{status === "ready" && (
					<Button
						type="button"
						variant="ghost"
						className="openreview-action ml-auto"
						size="icon-xs"
						title={t("refresh")}
						aria-label={t("refresh")}
						disabled={state.refreshing}
						aria-busy={state.refreshing}
						onClick={() => void load("refresh")}
					>
						<RefreshCw
							className={state.refreshing ? "animate-spin" : undefined}
							aria-hidden
						/>
					</Button>
				)}
			</div>
			<div
				data-review-scroll
				className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
			>
				{status === "ready" ? (
					<div key={state.revision}>
						<ReviewTimestamp {...state} />
						{state.refreshError && (
							<p className="pt-2 text-xs text-muted-foreground" role="status">
								{t(
									state.refreshError === "failed"
										? "refreshFailed"
										: "rateLimited",
								)}
							</p>
						)}
						<ReviewList forum={state.forum} />
					</div>
				) : (
					<div className="flex flex-col items-start gap-2 py-2 text-xs text-muted-foreground">
						<p role="status">
							{status === "verification" && supportsSidebarBrowser()
								? t("verificationInSidebar")
								: t(status)}
						</p>
						{status !== "loading" && (
							<Button
								type="button"
								variant="outline"
								size="xs"
								onClick={() =>
									void load(status === "verification" ? "verify" : "refresh")
								}
							>
								{status === "verification" ? t("verify") : t("retry")}
							</Button>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
