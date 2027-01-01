import type { OpenReviewCandidate_Serialize } from "@/generated/bindings";
import { isRepositoryVenue } from "@/lib/paper/venue-info";

export type ReviewCandidate = OpenReviewCandidate_Serialize;
export type ReviewHints = {
	title: string;
	authors: string[];
	publication?: string | null;
	year?: number | null;
};

/** Presentation only. Keep the original venue label on the forum. */
export function conference(
	venue?: string | null,
	fallbackYear?: number | null,
) {
	const label = venue?.trim().replaceAll("_", " ") ?? "";
	const year =
		label.match(/\b(?:19|20)\d{2}\b/)?.[0] ?? String(fallbackYear ?? "");
	const name = label
		.replace(/\b(?:19|20)\d{2}\b/g, "")
		.replace(
			/\b(?:oral|spotlight|poster|conference|submission|rejected|withdrawn|accepted|paper)\b/gi,
			"",
		)
		.replace(/[\s(),:/_-]+/g, " ")
		.trim();
	return { venue: name, year };
}

export type ReviewProblem =
	| "verification"
	| "accessRequired"
	| "notPublic"
	| "failed"
	| "rateLimited";

function words(text: string): string[] {
	return (
		text
			.normalize("NFKD")
			.toLowerCase()
			.replace(/\p{Mark}/gu, "")
			.match(/[\p{Letter}\p{Number}]+/gu) ?? []
	);
}

function titleSimilarity(a: string, b: string) {
	const left = words(a),
		right = words(b);
	if (!left.length || !right.length) return 0;
	if (left.join("") === right.join("")) return 1;
	const terms = new Set(right);
	const shared = new Set(left.filter((word) => terms.has(word))).size;
	return shared < 3 ? 0 : (2 * shared) / (new Set(left).size + terms.size);
}

/** A preprint's date gives no evidence for deciding between conference rounds. */
function submissionVenue(label?: string | null, year?: number | null) {
	if (
		!label ||
		isRepositoryVenue(label) ||
		/\b(?:corr|preprint)\b/i.test(label)
	)
		return null;
	const info = conference(label.replace(/\bsubmitted to\b/gi, ""), year);
	const name = words(info.venue).join(" ");
	return name ? { name, year: info.year } : null;
}

function authorKey(name: string) {
	return words(name).sort().join(" ");
}

function namedAuthors(authors: string[]) {
	return new Set(
		authors.map(authorKey).filter((name) => {
			if (/\b(?:anonymous|anonymized|unknown|redacted)\b/.test(name))
				return false;
			// Initials or a single surname cannot identify an author.
			return (
				name.split(" ").filter((part) => part.length > 1).length >= 2 ||
				/\p{Script=Han}{2,}/u.test(name)
			);
		}),
	);
}

function titleKey(title: string) {
	// Allow typographic differences, but retain version numbers and math symbols.
	return title
		.normalize("NFKC")
		.toLowerCase()
		.replace(/[\s\p{Dash_Punctuation}:,;!?"‘’“”']/gu, "");
}

export function sameReviewTitle(a: string, b: string) {
	const key = titleKey(a);
	return !!key && key === titleKey(b);
}

/** A shortcut to a reversible preview, never permission to persist a link.
 * Call only with a complete result set. Missing metadata is not a mismatch. */
export function uniqueReviewCandidate(
	hints: ReviewHints,
	candidates: readonly ReviewCandidate[],
): ReviewCandidate | null {
	const title = titleKey(hints.title);
	const names = namedAuthors(hints.authors);
	if (!title || !names.size) return null;
	const publication = submissionVenue(hints.publication, hints.year);
	let match: ReviewCandidate | null = null;
	for (const item of candidates) {
		if (titleKey(item.title) !== title) continue;
		const venue = submissionVenue(item.venue);
		if (publication && venue) {
			if (
				publication.name !== venue.name &&
				!venue.name.startsWith(`${publication.name} `)
			)
				continue;
			if (publication.year && venue.year && publication.year !== venue.year)
				continue;
		}
		const authors = namedAuthors(item.authors);
		const shared = [...authors].filter((name) => names.has(name)).length;
		if (authors.size && !shared) continue;
		// An anonymous or partially matching resubmission is still a competing
		// explanation. Do not break ties with the result order or rating.
		if (!shared || (match && match.url !== item.url)) return null;
		const total = Math.max(hints.authors.length, item.authors.length);
		if (
			shared !== total &&
			(shared < 2 ||
				shared / total < 0.75 ||
				!authors.has(authorKey(hints.authors[0] ?? "")))
		)
			return null;
		if (!venue && publication) return null;
		match = item;
	}
	return match;
}

/** Use authors and publication to order plausible title matches locally.
 * A score never writes a link. Multiple submissions remain separate choices. */
export function rankCandidates(
	hints: ReviewHints,
	candidates: ReviewCandidate[],
	matchesOnly = false,
) {
	const names = new Set(hints.authors.map(authorKey).filter(Boolean));
	const known = conference(hints.publication, hints.year);
	return candidates
		.map((candidate) => {
			const title = titleSimilarity(hints.title, candidate.title);
			const author = candidate.authors.some((name) =>
				names.has(authorKey(name)),
			);
			const found = conference(candidate.venue);
			const venue =
				!!found.venue &&
				found.venue.toLowerCase() === known.venue.toLowerCase();
			const year = !!found.year && found.year === known.year;
			return {
				candidate,
				title,
				score:
					title * 100 +
					Number(author) * 15 +
					Number(venue) * 8 +
					Number(year) * 3,
			};
		})
		.filter((item) => !matchesOnly || item.title >= 0.64)
		.sort((a, b) => b.score - a.score)
		.map((item) => item.candidate);
}
