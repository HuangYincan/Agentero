import type { TFunction } from "i18next";
import type { OpenReviewKind, OpenReviewNote } from "@/generated/bindings";
import { OPENREVIEW_CONTEXT_CHARS } from "@/lib/agent/selection-source-kind";

const order: Record<OpenReviewKind, number> = {
	decision: 0,
	review: 1,
	metaReview: 2,
	authorResponse: 3,
	reviewerComment: 3,
	comment: 3,
};

export type ReviewThread = {
	note: OpenReviewNote;
	replies: OpenReviewNote[];
	reviewNumber?: number;
};

export function openReviewSpeaker(
	note: OpenReviewNote,
	t: TFunction<"sidebar", "paperInfo.reviews">,
	reviewNumber?: number,
) {
	if (note.kind === "authorResponse") return t("author");
	if (note.kind === "review" || note.kind === "reviewerComment") {
		const number = note.kind === "review" ? reviewNumber : note.reviewerNumber;
		return number ? t("reviewer", { number }) : t("reviewerComment");
	}
	return t(note.kind);
}

export const REVIEW_BODY_FIELDS = [
	"summary",
	"strengths",
	"weaknesses",
	"questions",
] as const;
export const REVIEW_FIELDS = [
	"rating",
	"confidence",
	"decision",
	...REVIEW_BODY_FIELDS,
] as const;

/** Keep short replies intact. Measure the final format, including source links
 * or JSON escapes, to find the largest equal allowance for long fields. */
export function fitOpenReviewContext(
	render: (excerpt: (value: string) => string) => string,
	fieldLimit = OPENREVIEW_CONTEXT_CHARS,
) {
	const format = (limit: number) => {
		let clipped = false;
		const text = render((value) => {
			if (value.length <= limit) return value;
			clipped = true;
			return `${value.slice(0, limit).replace(/[\uD800-\uDBFF]$/, "")}…`;
		});
		return { text, clipped };
	};
	const full = format(fieldLimit);
	if (full.text.length <= OPENREVIEW_CONTEXT_CHARS) return full;
	let low = 0;
	let high = fieldLimit - 1;
	while (low < high) {
		const mid = Math.ceil((low + high) / 2);
		if (format(mid).text.length <= OPENREVIEW_CONTEXT_CHARS) low = mid;
		else high = mid - 1;
	}
	return format(low);
}

/** Include each review before spending the remaining budget on replies. */
export function openReviewContextNotes(notes: OpenReviewNote[]) {
	const threads = openReviewThreads(notes);
	return [
		...threads.map(({ note }) => note),
		...threads.flatMap(({ replies }) => replies),
	].slice(0, 64);
}

/** Keep the original discussion order under each review. General responses
 * and replies with no visible parent stay separate from the reviewers. */
export function openReviewThreads(notes: OpenReviewNote[]): ReviewThread[] {
	const byId = new Map(notes.map((note) => [note.id, note]));
	const threads = new Map<string, ReviewThread>();
	// Resolve each path once, including when children arrive first. A cycle
	// has no reliable root, so its notes stay separate.
	const roots = new Map<string, OpenReviewNote | null>();
	for (const note of notes) {
		let root: OpenReviewNote | null = note;
		const path = new Set<string>();
		while (
			root.replyTo &&
			(root.kind === "comment" ||
				root.kind === "authorResponse" ||
				root.kind === "reviewerComment")
		) {
			if (roots.has(root.id)) {
				root = roots.get(root.id) ?? null;
				break;
			}
			if (path.has(root.id)) {
				root = null;
				break;
			}
			path.add(root.id);
			const parent: OpenReviewNote | undefined = byId.get(root.replyTo);
			if (!parent) break;
			root = parent;
		}
		for (const id of path) roots.set(id, root);
		root ??= note;
		const thread = threads.get(root.id) ?? { note: root, replies: [] };
		if (note !== root) thread.replies.push(note);
		threads.set(root.id, thread);
	}
	// A reply can precede its review. Number only the roots, in publication order.
	let number = 0;
	return notes
		.flatMap((note) => {
			const thread = threads.get(note.id);
			if (!thread) return [];
			if (note.kind === "review") thread.reviewNumber = ++number;
			return [thread];
		})
		.sort((a, b) => order[a.note.kind] - order[b.note.kind]);
}

/** Only shorten a score followed by its textual definition. Keep other
 * scales (including fractions or verbal ratings) as supplied by the venue. */
export function shortOpenReviewScore(score: string): string {
	return /^(-?\d+(?:\.\d+)?)\s*[:：]/.exec(score)?.[1] ?? score;
}
