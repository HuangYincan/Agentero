import {
	commands,
	type OpenReviewAction,
	type OpenReviewResult,
} from "@/generated/bindings";
import i18n from "@/i18n";
import {
	paperForum,
	type ReviewProblem,
	type ReviewSummary,
	summarizeForum,
} from "@/lib/paper/openreview-discovery";
import { publishPaperReviews } from "@/lib/paper/openreview-index";
import { reviewFailure, reviewReadTarget } from "@/lib/paper/openreview-lookup";
import type { PaperMetadata } from "@/lib/paper/types";
import { callCommand } from "@/lib/platform/ipc";
import { notifyError } from "@/lib/platform/notify";
import { isRemoteVaultHandle } from "@/lib/vault/remote/remote-vault";
import { currentVaultSession } from "@/lib/vault/store";

export type ReviewState = { url: string; paperKey: string } & (
	| { status: "loading" }
	| {
			verificationAtStart: number;
			status: ReviewProblem;
	  }
	| ({
			status: "ready";
			revision: number;
			refreshing?: boolean;
			refreshError?: "failed" | "rateLimited";
	  } & OpenReviewResult)
);

export type ReviewListener = (
	summary?: ReviewSummary,
	snapshot?: OpenReviewResult,
	problem?: ReviewProblem,
) => void;

export function indexReviewResult(
	result: ReviewState | null,
	vaultPath: string | null,
	meta: PaperMetadata | null,
	onResult?: ReviewListener,
) {
	if (!result || result.status === "loading") return;
	const libraryPaper =
		vaultPath &&
		meta &&
		!isRemoteVaultHandle(vaultPath) &&
		paperForum(meta) === result.url;
	if (result.status !== "ready") {
		if (libraryPaper)
			publishPaperReviews(vaultPath, meta, { problem: result.status });
		onResult?.(undefined, undefined, result.status);
		return;
	}
	if (result.refreshing) return;
	const { forum, cached, cachePath } = result;
	const summary = summarizeForum(forum);
	if (libraryPaper && !result.refreshError)
		publishPaperReviews(vaultPath, meta, { summary, persisted: !!cachePath });
	onResult?.(summary, { forum, cached, cachePath: cachePath ?? null });
}

export async function readReview({
	url,
	paperKey,
	vaultPath,
	meta,
	action,
	verification,
	last,
}: {
	url: string;
	paperKey: string;
	vaultPath: string | null;
	meta: PaperMetadata | null;
	action: OpenReviewAction;
	verification: number;
	last: Extract<ReviewState, { status: "ready" }> | null;
}): Promise<ReviewState> {
	try {
		const snapshot = await callCommand(() =>
			commands.paperOpenreviewReviews(
				url,
				action,
				reviewReadTarget(vaultPath, meta),
			),
		);
		return {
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
		return last && (status === "failed" || status === "rateLimited")
			? { ...last, refreshError: status }
			: { url, paperKey, status, verificationAtStart: verification };
	}
}

/** Read the visible results in order, using the same access and indexing
 * rules as the sidebar. Only a non-public forum is safe to skip over. */
export async function checkReviewResults(
	urls: readonly string[],
	run: {
		signal: AbortSignal;
		checked: (url: string) => boolean;
		owner: (url: string) => PaperMetadata | undefined;
		record: (url: string, ...args: Parameters<ReviewListener>) => void;
		pending: (url: string | null) => void;
	},
) {
	const session = currentVaultSession();
	const { vaultPath } = session;
	const stale = () => run.signal.aborted || !session.isActive();
	// Avoid duplicate work when Strict Mode probes the mount.
	await Promise.resolve();
	for (const url of urls) {
		if (stale()) return;
		if (run.checked(url)) continue;
		const meta = run.owner(url) ?? null;
		run.pending(url);
		const result = await readReview({
			url,
			vaultPath,
			meta,
			paperKey: meta?.path ?? "",
			action: "open",
			verification: 0,
			last: null,
		});
		if (stale()) return;
		indexReviewResult(result, vaultPath, meta, (...args) =>
			run.record(url, ...args),
		);
		if (result.status === "ready" || result.status === "notPublic") continue;
		if (result.status === "failed")
			notifyError(i18n.t("sidebar:openReviewDiscovery.checkFailed"));
		break;
	}
	if (!stale()) run.pending(null);
}
