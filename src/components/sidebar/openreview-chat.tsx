import { MessageSquarePlus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { addSelectionToChat } from "@/components/selection/add-selection-to-chat";
import { Button } from "@/components/ui/button";
import { ContextMenuItem } from "@/components/ui/context-menu";
import type { OpenReviewForum } from "@/generated/bindings";
import type { ReviewThread } from "@/lib/paper/openreview";
import { openReviewQuote } from "@/lib/paper/openreview-quote";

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

export function OpenReviewChatButton({ forum }: { forum: OpenReviewForum }) {
	const { t, i18n } = useTranslation("sidebar", {
		keyPrefix: "paperInfo.reviews",
	});
	return (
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
	);
}
