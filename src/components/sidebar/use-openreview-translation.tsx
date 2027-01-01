import { Languages, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { OpenReviewPosts } from "@/components/sidebar/openreview-thread";
import { useOpenReviewTask } from "@/components/sidebar/use-openreview-task";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { useSettings } from "@/hooks/use-app-stores";
import type { ReviewThread } from "@/lib/paper/openreview";
import {
	reviewPassages,
	translateReviewPassages,
} from "@/lib/paper/openreview-translation";

type Selection = {
	thread: ReviewThread;
	label: string;
	trigger: HTMLAnchorElement | null;
	passages: string[];
	language: string;
};

// One task per open discussion. Start only from the menu or an explicit
// retry. Switching papers or changing translation services cancels the work.
export function useOpenReviewTranslation(url: string) {
	const { t, i18n } = useTranslation("sidebar", {
		keyPrefix: "paperInfo.reviews",
	});
	const translate = useSettings((s) => s.translate);
	const language = [
		translate.provider,
		translate.provider === "agent" && translate.agentId,
		translate.provider === "agent" && translate.modelId,
		translate.sourceLang,
		translate.targetLang,
		i18n.language,
	].join(":");
	const [selection, setSelection] = useState<Selection | null>(null);
	const { task, run, stop } =
		useOpenReviewTask<Map<string, string>>("translate");
	const [original, setOriginal] = useState(false);
	const [done, setDone] = useState(0);

	useEffect(() => {
		if (selection && selection.language !== language) {
			stop();
			setSelection(null);
		}
	}, [selection, language, stop]);

	function start(passages: string[]) {
		setOriginal(false);
		setDone(0);
		void run((signal) => translateReviewPassages(passages, signal, setDone));
	}
	function translateThread(
		thread: ReviewThread,
		label: string,
		trigger: HTMLAnchorElement | null,
	) {
		const passages = reviewPassages([thread.note, ...thread.replies]);
		if (!passages.length) return;
		setSelection({ thread, label, trigger, passages, language });
		start(passages);
	}
	function close() {
		stop();
		setSelection(null);
	}
	const translations =
		task.status === "ready" && !original ? task.result : undefined;
	const running = task.status === "running";
	const dialog = selection && (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) close();
			}}
		>
			<DialogContent
				aria-describedby={undefined}
				className="flex! max-h-[82vh] min-h-0 flex-col gap-3 overflow-hidden sm:max-w-xl"
				onCloseAutoFocus={(event) => {
					if (selection.trigger?.isConnected) {
						event.preventDefault();
						selection.trigger.focus({ preventScroll: true });
					}
				}}
				onClick={(event) => {
					if (
						event.defaultPrevented &&
						event.target instanceof Element &&
						event.target.closest("a[href]")
					)
						close();
				}}
			>
				<DialogHeader className="shrink-0">
					<div className="flex flex-wrap items-center gap-2">
						<DialogTitle className="text-sm">{selection.label}</DialogTitle>
						<Button
							type="button"
							variant="outline"
							size="xs"
							onClick={() => {
								if (running) return stop();
								if (task.status === "ready") return setOriginal(!original);
								start(selection.passages);
							}}
						>
							{running ? <Square aria-hidden /> : <Languages aria-hidden />}
							{running
								? t("stop")
								: task.status === "ready"
									? t(original ? "showTranslation" : "showOriginal")
									: task.status === "failed"
										? t("retry")
										: t(
												selection.thread.replies.length
													? "translateThread"
													: "translate",
											)}
						</Button>
						{running && (
							<span
								role="status"
								className="text-caption text-muted-foreground tabular-nums"
							>
								{done}/{selection.passages.length}
							</span>
						)}
					</div>
					{task.status === "failed" && (
						<span
							role="alert"
							className="text-destructive text-xs [overflow-wrap:anywhere]"
						>
							{task.message}
						</span>
					)}
				</DialogHeader>
				<div
					data-review-scroll
					className="@container/reviews flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
				>
					<OpenReviewPosts
						thread={selection.thread}
						url={url}
						translations={translations}
					/>
				</div>
			</DialogContent>
		</Dialog>
	);
	return { translateThread, dialog };
}
