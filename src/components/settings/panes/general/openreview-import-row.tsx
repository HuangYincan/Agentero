import { useCallback, useId, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings/settings-layout";
import { Switch } from "@/components/ui/switch";
import {
	onReviewImportPreference,
	reviewOnImportSince,
	setReviewOnImport,
} from "@/lib/paper/openreview-preferences";
import { notifyError } from "@/lib/platform/notify";

export function OpenReviewImportRow({ vaultPath }: { vaultPath: string }) {
	const { t } = useTranslation("settings", {
		keyPrefix: "general.openreviewImport",
	});
	const id = useId();
	const subscribe = useCallback(
		(changed: () => void) => onReviewImportPreference(vaultPath, changed),
		[vaultPath],
	);
	const enabled = useSyncExternalStore(
		subscribe,
		() => !!reviewOnImportSince(vaultPath),
	);
	return (
		<SettingsRow label={t("label")} htmlFor={id} description={t("description")}>
			<Switch
				className="enabled:hover:ring-2 enabled:hover:ring-foreground/20 enabled:active:ring-foreground/30"
				id={id}
				checked={enabled}
				onCheckedChange={(value) => {
					try {
						setReviewOnImport(vaultPath, value);
					} catch {
						notifyError(t("failed"));
					}
				}}
			/>
		</SettingsRow>
	);
}
