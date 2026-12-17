import type { SeedFiles } from "@lifeos/data";
// The public starter kit, bundled with the app. The personal setup is never
// bundled: it is imported at runtime from a file (DECISIONS.md D-037).
import areas from "../../../../seed/areas.json";
import decisionTrees from "../../../../seed/decision_trees.json";
import finance from "../../../../seed/finance.json";
import journalTemplates from "../../../../seed/journal_templates.json";
import library from "../../../../seed/library.json";
import playbook from "../../../../seed/playbook.json";
import quotes from "../../../../seed/quotes.json";
import timers from "../../../../seed/timers.json";
import widgetPages from "../../../../seed/widget_pages.json";

export const STARTER_FILES: SeedFiles = {
  areas,
  decision_trees: decisionTrees,
  finance,
  journal_templates: journalTemplates,
  library,
  playbook,
  quotes,
  timers,
  widget_pages: widgetPages,
};
