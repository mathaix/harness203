# Harness203 Cloud views

The Chrome panel and the signed-in website share a light palette, heading face and line icons. Each repository ships its own styles so the extension can open offline. The panel also supports dark mode. Compare `static/panel.css` with `public/account/account.css` in the website checkout when changing a shared role.

| Role | Panel | Website | Light value |
| --- | --- | --- | --- |
| Page | `--bg` | `--bg` | `#f9f7f3` |
| Surface | `--panel` | `--surface` | `#ffffff` |
| Heading and body | `--text` | `--text` | `#1c1917` |
| Supporting text | `--muted` | `--muted` | `#5c564f` |
| Row divider | `--line` | `--line` | `#e2ddd4` |
| Selection and primary action | `--accent` | `--accent` | `#9a3412` |
| Success | `--good` | `--good` | `#166534` |
| Failure | `--bad` | `--bad` | `#b91c1c` |

## Reading order

Use Chakra Petch for view headings, 20 px in Chat and 22 px on the account page. Lead a row with its name or question. Keep the type, source and time quieter. Use a divider between items, 8–12 px between related controls and 20–24 px between task groups. Reserve a filled copper button for the next primary action. Pair each status color with words or an icon.

- **Chat.** Offer suggestions for the current page. Show the banner with empty local history. Returning users can read up to three recent answers from the exact site origin when history is enabled. A local answer does not start a new run. Keep the composer available.
- **Steps.** Group consecutive completed steps behind a summary. Keep attached-tab destinations, approvals, running steps, failures and output cards visible. Expanding the group leaves technical details under the existing developer setting.
- **Workspace.** Put search and filters above recent work. Keep pins, the source and the last update visible in the list. Use the same outline icons for the same kinds of items. On desktop keep the preview beside the list. On phones return to the selected row when closing the preview.
- **Navigation.** Keep the active view distinct by shape and color. At 760 px and below, Sections reveals navigation and account identity together. The Escape key closes the list and restores focus. The slash key focuses saved-work search outside editable fields.

## Verification

Check first use, a returning visit, history off and an expanded answer in light and dark panels. At 280 px the model picker and Send must remain separate. On the account site at 320 and 390 px wide, check that the first item in a populated workspace fits on an 844 px screen with default filters. Check keyboard navigation, long addresses, pinned items, and returning from a preview without losing scroll position.
