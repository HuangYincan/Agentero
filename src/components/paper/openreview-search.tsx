import {
	ArrowRight,
	ChevronDown,
	Link2,
	Loader2,
	Search,
	SlidersHorizontal,
} from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { OpenReviewIcon } from "@/components/icons/paper-service-icons";
import { SegmentedControl } from "@/components/shared/segmented-control";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupButton,
	InputGroupInput,
} from "@/components/ui/input-group";
import {
	Popover,
	PopoverAnchor,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { useOverlayRegistration } from "@/hooks/use-overlay-registration";
import type { ReviewSearchState } from "@/hooks/use-review-search";
import { cn } from "@/lib/core/utils";
import type { ReviewCandidate } from "@/lib/paper/openreview-discovery";

export function OpenReviewSearch({
	search,
	appearance,
	active = true,
	onPaste,
}: {
	search: ReviewSearchState;
	appearance: "landing" | "results" | "picker";
	active?: boolean;
	onPaste?: (candidate: ReviewCandidate) => void;
}) {
	const landing = appearance === "landing";
	const picker = appearance === "picker";
	const { t } = useTranslation("sidebar", { keyPrefix: "openReviewDiscovery" });
	const { query, change, run, busy, url } = search;
	const [open, setOpen] = useState(false);
	const input = useRef<HTMLInputElement>(null);
	if (!active && open) setOpen(false);
	// The host handles Escape before the parent dialog's Radix listener.
	useOverlayRegistration("openreview-search-options", open, () =>
		setOpen(false),
	);
	const mode = query.byAuthor ? "author" : "title";
	const options = [query.byAuthor && t("authorSearch"), query.group.trim()]
		.filter(Boolean)
		.join(" · ");
	const optionsLabel = options
		? `${t("searchOptions")} · ${options}`
		: t("searchOptions");
	const submitLabel = t(busy ? "searchBusy" : url ? "paste" : "search");
	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		event.stopPropagation();
		setOpen(false);
		if (busy) return;
		if (url && onPaste) onPaste({ url, title: url, authors: [], venue: null });
		else if (query.term.trim()) void run();
		else input.current?.focus();
	}

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverAnchor asChild>
				<form onSubmit={submit} aria-label="OpenReview">
					<InputGroup
						className={cn(
							"bg-card",
							landing &&
								"h-11 rounded-full shadow-xs hover:shadow-sm dark:bg-muted",
							picker && "h-9",
						)}
					>
						<InputGroupAddon
							className={cn(
								"py-0",
								landing &&
									"pl-4 pr-1 @max-[11rem]/review-home:pl-2 @max-[11rem]/review-home:pr-0 @max-[11rem]/review-home:[&_svg]:hidden",
								appearance === "results" && "has-[>button]:ml-0 pl-1",
							)}
						>
							{appearance === "results" ? (
								<InputGroupButton
									size="icon-xs"
									disabled={busy}
									className="openreview-action"
									aria-label={t("backHome")}
									title={t("backHome")}
									onClick={() =>
										change({ term: "", group: "", byAuthor: false })
									}
								>
									<OpenReviewIcon className="size-4" />
								</InputGroupButton>
							) : (
								<Search
									className={landing ? "size-4.5" : "size-4"}
									aria-hidden
								/>
							)}
						</InputGroupAddon>
						<InputGroupInput
							ref={input}
							type="search"
							className={cn(
								"h-full text-ellipsis focus:text-clip",
								!landing && "text-xs",
							)}
							disabled={busy}
							value={query.term}
							maxLength={512}
							aria-label={t(query.byAuthor ? "queryAuthor" : "queryTitle")}
							placeholder={t(query.byAuthor ? "queryAuthor" : "plazaSearch")}
							onChange={(event) => change({ term: event.target.value })}
						/>
						<InputGroupAddon
							align="inline-end"
							className={cn(
								"gap-0.5 py-0 has-[>button]:mr-0",
								landing && "pr-3 @max-[11rem]/review-home:pr-2",
							)}
						>
							{!url && (
								<PopoverTrigger asChild>
									<InputGroupButton
										size="icon-xs"
										disabled={busy}
										aria-label={optionsLabel}
										title={optionsLabel}
										className={cn(
											"openreview-action relative",
											options && "bg-accent text-foreground",
										)}
									>
										<SlidersHorizontal
											className={landing ? "size-4" : "size-3.5"}
											aria-hidden
										/>
										{options && (
											<span
												aria-hidden
												className="absolute right-0 top-0 size-1.5 rounded-full bg-primary"
											/>
										)}
									</InputGroupButton>
								</PopoverTrigger>
							)}
							{(query.term.trim() || busy) && (
								<InputGroupButton
									type="submit"
									size="icon-xs"
									disabled={busy}
									aria-label={submitLabel}
									title={submitLabel}
									className="openreview-action text-foreground"
								>
									{busy ? (
										<Loader2 className="animate-spin" aria-hidden />
									) : url ? (
										<Link2 aria-hidden />
									) : appearance !== "results" ? (
										<ArrowRight aria-hidden />
									) : (
										<Search aria-hidden />
									)}
								</InputGroupButton>
							)}
						</InputGroupAddon>
					</InputGroup>
				</form>
			</PopoverAnchor>
			<PopoverContent
				sideOffset={6}
				collisionPadding={8}
				align="end"
				aria-label={t("searchOptions")}
				className="w-56 max-w-(--radix-popover-trigger-width) max-h-(--radix-popover-content-available-height) overflow-y-auto bg-popover"
			>
				<form onSubmit={submit} className="flex flex-col gap-2">
					<SegmentedControl
						itemClassName="openreview-action"
						fullWidth
						size="xs"
						ariaLabel={t("searchBy")}
						value={mode}
						options={[
							{ value: "title", label: t("titleMode") },
							{ value: "author", label: t("authorSearch") },
						]}
						onChange={(value) => change({ byAuthor: value === "author" })}
					/>
					<Input
						type="search"
						className="h-7 text-xs"
						maxLength={128}
						value={query.group}
						aria-label={t("venue")}
						placeholder={t("queryGroup")}
						onChange={(event) => change({ group: event.target.value })}
					/>
					<div className="flex flex-wrap items-center justify-between gap-1.5">
						<Button
							type="button"
							variant="ghost"
							size="xs"
							disabled={!options}
							className="openreview-action"
							onClick={() => change({ byAuthor: false, group: "" })}
						>
							{t("clear")}
						</Button>
						<Button type="submit" size="xs">
							{query.term.trim() ? t("search") : t("apply")}
						</Button>
					</div>
				</form>
			</PopoverContent>
		</Popover>
	);
}

export function ReviewSearchFeedback({
	search,
}: {
	search: ReviewSearchState;
}) {
	const { t } = useTranslation("sidebar", { keyPrefix: "openReviewDiscovery" });
	const { error, busy, items } = search;
	if (error)
		return (
			<p className="text-xs text-destructive" role="alert">
				{t(error)}
			</p>
		);
	if (!busy && items?.length === 0)
		return (
			<p className="text-xs text-muted-foreground" role="status">
				{t("searchEmpty")}
			</p>
		);
	return null;
}

export function MoreReviewResults({ search }: { search: ReviewSearchState }) {
	const { t } = useTranslation("sidebar", { keyPrefix: "openReviewDiscovery" });
	const { next, busy, run } = search;
	if (next === null) return null;
	return (
		<Button
			type="button"
			variant="ghost"
			size="sm"
			disabled={busy}
			className="openreview-action w-full"
			onClick={() => void run(next)}
		>
			<ChevronDown aria-hidden />
			{t("loadMore")}
		</Button>
	);
}
