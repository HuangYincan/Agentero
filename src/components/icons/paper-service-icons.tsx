/** alphaXiv brand mark (shared by Paper Info and the open-with menu). */
export function AlphaXivIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
			<title>alphaXiv</title>
			<path
				d="M2.8 10.2 8 5c1.3-1.3 3.5-1.2 4.7.2l3 3.3"
				stroke="currentColor"
				strokeWidth="3.1"
				strokeLinecap="square"
				strokeLinejoin="miter"
			/>
			<path
				d="M12.2 8.4 7.7 13c-1.2 1.2-1.2 3.1 0 4.3 1.2 1.2 3.2 1.1 4.3-.1L21 8.1"
				stroke="currentColor"
				strokeWidth="3.1"
				strokeLinecap="square"
				strokeLinejoin="miter"
			/>
			<path
				d="m16.9 14.2 4.2 4.2"
				stroke="currentColor"
				strokeWidth="3.1"
				strokeLinecap="square"
			/>
		</svg>
	);
}

/** OpenReview mark (shared by Paper Info and the open-with menu). */
export function OpenReviewIcon({
	className,
	monochrome = false,
}: {
	className?: string;
	monochrome?: boolean;
}) {
	return (
		<svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
			<title>OpenReview</title>
			{monochrome ? (
				<path
					fill="currentColor"
					fillRule="evenodd"
					d="M5 0H19Q24 0 24 5V19Q24 24 19 24H5Q0 24 0 19V5Q0 0 5 0ZM5.1 12a6.9 7.9 0 1 0 13.8 0a6.9 7.9 0 1 0-13.8 0ZM7.7 12a4.3 5.3 0 1 0 8.6 0a4.3 5.3 0 1 0-8.6 0Z"
				/>
			) : (
				<>
					<rect width="24" height="24" rx="5" fill="#8C1B13" />
					<ellipse
						cx="12"
						cy="12"
						rx="5.6"
						ry="6.6"
						stroke="#FFFFFF"
						strokeWidth="2.6"
					/>
				</>
			)}
		</svg>
	);
}
