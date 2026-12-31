import {
	commands,
	type OpenReviewAction,
	type OpenReviewResult,
} from "@/generated/bindings";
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
import { isRemoteVaultHandle } from "@/lib/vault/remote/remote-vault";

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
