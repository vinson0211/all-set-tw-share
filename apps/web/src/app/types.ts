export type PrimaryView =
  "overview" | "budget" | "assets" | "activity" | "settings";

export type MobileSettingsView =
  | "data-sources"
  | "sync-notifications"
  | "exchange-rates"
  | "classification-rules"
  | "budget-settings"
  | "ai-assistant"
  | "about";

export type View = PrimaryView | MobileSettingsView | "more";

export type { RuntimeResponse as RuntimeInfo } from "@taiwan-fin-hub/shared";
