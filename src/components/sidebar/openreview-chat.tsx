import { MessageSquarePlus, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { addSelectionToChat } from "@/components/selection/add-selection-to-chat";
import { Button } from "@/components/ui/button";
import { ContextMenuItem } from "@/components/ui/context-menu";
import type { OpenReviewForum } from "@/generated/bindings";
import { createSelectionContext } from "@/lib/agent/selection-store";
import type { ReviewThread } from "@/lib/paper/openreview";
import { openReviewQuote } from "@/lib/paper/openreview-quote";
import { chatInputRecipient } from "@/lib/workspace/agent/chat-input-surface";
import { presentAgentComposer } from "@/lib/workspace/agent/composer-focus";
import { submitOpenReviewAnalysis } from "@/lib/workspace/agent/context-attach";

export function OpenReviewChatItem({
	forum,
	thread,
}: {
	forum: OpenReviewForum;
	thread: ReviewThread;
}) {
	const { t, i18n } = useTranslation("sidebar", {
		keyPrefix: "paperInfo.reviews",
	});
	return (
		<ContextMenuItem
			data-review-chat=""
			title={t("addThread")}
			onSelect={() =>
				addSelectionToChat(
					openReviewQuote(forum, [thread.note, ...thread.replies], t),
				)
			}
		>
			{i18n.t("sidebar:fileTree.addToChat")}
		</ContextMenuItem>
	);
}

export function OpenReviewChatActions({
	forum,
	paperPath,
}: {
	forum: OpenReviewForum;
	paperPath?: string;
}) {
	const { t, i18n } = useTranslation("sidebar", {
		keyPrefix: "paperInfo.reviews",
	});

	function analyze() {
		const selection = createSelectionContext(
			openReviewQuote(forum, undefined, t),
		);
		if (!selection) return;
		const recipient = chatInputRecipient();
		submitOpenReviewAnalysis(recipient, selection, paperPath);
		presentAgentComposer({ scopeId: recipient.scopeId, preserveCaret: true });
	}
	return (
		<>
			{forum.notes.some((note) => note.kind !== "decision") && (
				<Button
					type="button"
					size="xs"
					variant="ghost"
					className="openreview-action"
					data-review-chat=""
					title={t("analyzeHint")}
					onClick={analyze}
				>
					<Sparkles className="hidden @[13rem]/reviews:block" aria-hidden />
					{t("analyze")}
				</Button>
			)}
			<Button
				type="button"
				data-review-chat=""
				variant="ghost"
				className="openreview-action"
				size="xs"
				title={t("addDiscussion")}
				onClick={() => addSelectionToChat(openReviewQuote(forum, undefined, t))}
			>
				<MessageSquarePlus
					className="hidden @[13rem]/reviews:block"
					aria-hidden
				/>
				{i18n.t("sidebar:fileTree.addToChat")}
			</Button>
		</>
	);
}
