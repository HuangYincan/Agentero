import { paperForum } from "@/lib/paper/openreview-discovery";
import type { PaperMetadata } from "@/lib/paper/types";

export function canCheckOpenReview(paper: PaperMetadata) {
	if (!paper.path) return false;
	if (paperForum(paper)) return true;
	return (
		!paper.openreview_url?.trim() &&
		paper.meta_source !== "local" &&
		paper.meta_source !== "local-unresolved" &&
		paper.meta_source !== "webpage" &&
		!!paper.title?.trim() &&
		paper.title.length <= 512 &&
		!["book", "bookSection", "webpage", "attachment", "note"].includes(
			paper.zotero_item_type ?? "",
		)
	);
}
