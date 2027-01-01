import { ArrowRight, ExternalLink } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { openReviewInSidebar } from "@/components/sidebar/openreview-link";
import { TREE_ROW_TEXT_STATE } from "@/components/sidebar/tree-row-styles";
import type { OpenReviewNote } from "@/generated/bindings";
import { cn } from "@/lib/core/utils";
import { openReviewPostHref } from "@/lib/paper/external-links";
import {
	openReviewSpeaker,
	REVIEW_BODY_FIELDS,
	REVIEW_FIELDS,
	type ReviewThread,
} from "@/lib/paper/openreview";

// Keep review text plain. Blank lines separate paragraphs, and common list
// markers get a hanging indent even when a translation omits the space.
function ReviewParagraphs({ text }: { text: string }) {
	const source = text.replace(/\r\n?/g, "\n");
	return (
		<div className="whitespace-pre-wrap">
			{Array.from(source.matchAll(/[^\n]+/g), ({ 0: line, index }) => {
				const marker = line.match(
					/^(?:[-•]|\(\d{1,3}\))(?=[ \t]|\p{Script=Han})[ \t]*/u,
				)?.[0];
				return (
					<div
						key={index}
						className={cn(
							source.endsWith("\n\n", index) && "mt-2",
							marker && "flex items-baseline gap-2",
						)}
					>
						{marker ? (
							<>
								<span className="shrink-0 text-muted-foreground tabular-nums">
									{marker}
								</span>
								<span className="min-w-0">{line.slice(marker.length)}</span>
							</>
						) : (
							line
						)}
					</div>
				);
			})}
		</div>
	);
}

function NoteText({
	note,
	isReply = false,
	render,
}: {
	note: OpenReviewNote;
	isReply?: boolean;
	render: (value: string) => string;
}) {
	const { t } = useTranslation("sidebar", { keyPrefix: "paperInfo.reviews" });
	return (
		<div className="select-text space-y-5 text-sm leading-[1.75] tracking-normal text-foreground/90 @[24rem]/reviews:text-base @[24rem]/reviews:leading-[1.75] [overflow-wrap:anywhere]">
			{(isReply ? REVIEW_FIELDS : REVIEW_BODY_FIELDS).map((key) =>
				note[key] ? (
					<section key={key}>
						<h3 className="mb-1.5 font-semibold text-base leading-snug text-foreground">
							{t(key)}
						</h3>
						<ReviewParagraphs
							text={
								key === "rating" || key === "confidence" || key === "decision"
									? note[key]
									: render(note[key])
							}
						/>
					</section>
				) : null,
			)}
			{note.text && <ReviewParagraphs text={render(note.text)} />}
		</div>
	);
}

// Scroll only the translation dialog and leave the PDF at its current position.
function showParent(button: HTMLButtonElement, id: string) {
	const target = button.ownerDocument.getElementById(id);
	const viewport = target?.closest<HTMLElement>("[data-review-scroll]");
	if (!target || !viewport) return;
	target.focus({ preventScroll: true });
	const bounds = viewport.getBoundingClientRect();
	const start = bounds.top;
	const { top, bottom } = target.getBoundingClientRect();
	if (top < start || bottom > bounds.bottom)
		viewport.scrollTop += top - start - 16;
}

/** Link to the direct parent, even when other responses arrived in between. */
export function OpenReviewPosts({
	thread,
	url,
	translations,
}: {
	thread: ReviewThread;
	translations?: ReadonlyMap<string, string>;
	url: string;
}) {
	const { t } = useTranslation("sidebar", { keyPrefix: "paperInfo.reviews" });
	const prefix = useId();
	const render = (text: string) => translations?.get(text) ?? text;
	const posts = [thread.note, ...thread.replies].map((note, index) => ({
		note,
		index,
		id: `${prefix}-${index}`,
		speaker: openReviewSpeaker(note, t, thread.reviewNumber),
	}));
	const byId = new Map(posts.map((post) => [post.note.id, post]));
	return posts.map(({ note, index, id, speaker }) => {
		const parent = index && note.replyTo ? byId.get(note.replyTo) : undefined;
		const target = parent?.index
			? `${parent.speaker} #${parent.index}`
			: parent?.speaker;
		const preview = parent
			? (parent.note.text ??
				parent.note.questions ??
				parent.note.summary ??
				parent.note.weaknesses ??
				parent.note.strengths)
			: null;
		const quote = (preview ? render(preview) : null)
			?.slice(0, 128)
			.replace(/[\uD800-\uDBFF]$/, "")
			.replace(/\s+/g, " ")
			.trim();
		const jump = parent && t("jumpToPost", { target });
		return (
			<div
				key={note.id}
				id={id}
				tabIndex={-1}
				className={cn(
					"group/post flow-root min-w-0 shrink-0 outline-none",
					index > 0 && "rounded-lg bg-muted/60 p-3 @[24rem]/reviews:p-4",
				)}
			>
				<a
					className={cn(
						TREE_ROW_TEXT_STATE,
						"openreview-action group/source float-right ml-2 inline-grid h-6 min-w-6 place-items-center rounded-sm text-xs tabular-nums group-focus/post:text-brand-ink focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring",
					)}
					href={openReviewPostHref(url, note.id)}
					onClick={openReviewInSidebar}
					target="_blank"
					rel="noreferrer"
					title={t("source")}
					aria-label={index ? `${t("source")} #${index}` : t("source")}
				>
					<ExternalLink
						className={cn(
							"col-start-1 row-start-1 size-3.5",
							index > 0 &&
								"opacity-0 group-hover/source:opacity-100 group-focus-visible/source:opacity-100",
						)}
						aria-hidden
					/>
					{index > 0 && (
						<span className="col-start-1 row-start-1 group-hover/source:opacity-0 group-focus-visible/source:opacity-0">
							#{index}
						</span>
					)}
				</a>
				{parent && (
					<button
						type="button"
						aria-controls={parent.id}
						title={quote ? `${jump}\n${quote}` : jump}
						aria-label={`${speaker} ${t("respondsTo", { target })}`}
						aria-description={quote || undefined}
						className="openreview-action group/reply -ml-1 mb-1.5 flex min-h-6 rounded-md px-1 transition-colors duration-(--motion-duration-micro) cursor-pointer flex-wrap items-baseline gap-x-1.5 text-left text-sm leading-6 outline-none [overflow-wrap:anywhere] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
						onClick={(e) => showParent(e.currentTarget, parent.id)}
					>
						<span className="font-semibold group-focus/post:text-brand-ink group-focus/post:underline group-focus/post:underline-offset-2">
							{speaker}
						</span>
						<span className="inline-flex min-w-0 items-baseline gap-1 text-xs text-muted-foreground group-hover/reply:text-foreground group-hover/reply:underline">
							<ArrowRight className="size-3 shrink-0 self-center" aria-hidden />
							{target}
						</span>
					</button>
				)}
				<NoteText note={note} isReply={index > 0} render={render} />
			</div>
		);
	});
}
