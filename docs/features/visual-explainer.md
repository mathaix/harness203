# Visual Explainer

## User outcome

Ask “Where does a $6 pour-over go? Research it, explain it in one minute with charts and narration, and prepare it for recording.” Review the evidence, play the explanation and choose whether to save a video. A missing source must remain a visible gap. A hypothetical café budget must stay labeled as an example, including in the recording.

## Flow

1. Select **Visual Explainer** in Chat or type `/visual-explainer`. The model checks this chat’s evidence and tables first, then uses the existing search, page and extraction tools under their normal approval rules. Research can use the network. The model chooses the sources and writes the story.
2. The skill supplies a bounded plan to `visual_explainer`. The panel checks references against this chat. Show the timing, titles, narration, chart values and sources together in the existing tool approval. No implicit visits to sources.
3. Open one local Video Grid tab, paused. One clock selects the act, chart reveal, caption, local clip position and audio offset. Scrub or select a chapter to review. Inspect the transcript, chart data and source notes outside the picture. Respect reduced motion.
4. Optionally add a local image or muted video to a chapter and one recorded narration file for the whole story. Browser speech uses an available on-device voice for preview. Browser speech cannot be captured by the canvas recorder. Show exactly which audio will be included before recording.
5. Record from the beginning at normal speed on explicit user action. Capture only the 16:9 picture and optional attached voice track. Stop on completion, manual stop or hiding the tab. Offer the resulting WebM for local download. No microphone, screen sharing, system audio, background capture, account or new Chrome permissions.

## Contract

- One title and 1–12 acts totaling at most three minutes. Each act has a heading, whole seconds, narration, one or more references, and optionally a single key figure or a labeled bar chart or cost breakdown. Bound labels and values. Compute percentages from the supplied numbers. Keep an act visible across its entire interval, including replay and the final still.
- For a research claim, cite an existing E result and a short exact passage, or an existing t table and its row. Distinguish user input and illustrative data. Reference matching confirms that the passage or row exists. The viewer still needs to assess the claim and the model’s interpretation. Keep sources legible and available with the transcript.
- Only the enabled, fingerprinted built-in skill can use the tool. No new capabilities for ordinary Chat or hooks. The approved snapshot travels over the existing one-use channel and is checked again in the grid. No scripts, markup, file paths or remote assets in the plan. The tab holds local files in memory. Reload requires a fresh plan.
- Live provider embeds remain in ordinary Video Grid. No iframe capture, automatic publication, cloud renderer or changes to the motion and playback semantics of existing scenes.

## Worked example

For a repeatable demo, supply an illustrative budget in the prompt. For real research, have the model replace those assumptions with documented figures, explain the limits and omit unsupported numbers.

| Time | Chapter | Picture | Source |
|---|---|---|---|
| 0–12 s | Where does your $6 go? | $6.00 figure | Example |
| 12–32 s | Anatomy of a pour-over | Breakdown with dollar amounts and rounded shares | Example |
| 32–47 s | The cost of a cup | The same amounts on a common bar scale | Example |
| 47–60 s | The biggest expense | 65% figure | Example |

The [tool schema](../../tools/visual-explainer/tool.json) defines the accepted fields. This is the second entry in the `acts` array.

```json
{
  "title": "Anatomy of a pour-over",
  "seconds": 20,
  "sources": [{"id": "example"}],
  "narration": "In this example, the café spends three dollars and ninety cents on labor and rent. That leaves two dollars and ten cents for the other costs of a six-dollar cup.",
  "chart": {
    "kind": "breakdown",
    "unit": "$",
    "items": [
      {"label": "Farm and mill", "value": 0.35},
      {"label": "Freight and roasting", "value": 0.85},
      {"label": "Café labor and rent", "value": 3.90},
      {"label": "Other expenses", "value": 0.90}
    ]
  }
}
```

For a researched chapter, replace the example reference with a passage such as `{"id":"E2","quote":"the exact words from the result"}` or a table row such as `{"id":"t1","row":3}`. The panel checks each ID in the active chat. Rows start at one, excluding the header. Source excerpts stay in the sidebar. The video shows short source references.

## Playback and delivery

| Operation | Behavior |
|---|---|
| Play or seek | Recompute the active chapter from elapsed time. Resume a local audio track at the same offset. Caption timing is estimated from text length. |
| Attach media | A chapter without a chart can show one local image or looping muted video. The recording contains the selected picture. |
| Save script | Download act lengths and narration as JSON. On macOS the optional [voice helper](../../scripts/explainer-voice.mjs) turns it into one WAV with each act starting on cue. The helper reports overlong acts. |
| Record | Return to the start and lock navigation while recording. Target 30 fps at 1600×900. An attached audio file replaces the preview voice. With no file the WebM is silent. |
| Stop or finish | Offer the WebM for download. If audio ends early, the rest is silent. If it runs long, the recording stops with the last act. |
| Reload | Drop the in-memory session. Return to Chat for a fresh presentation. |

See the [user guide](../guide.md#turn-research-into-a-visual-explainer) for playback and narration instructions.

## Acceptance

- The coffee example runs for 60 seconds without stitching. Its example split totals $6.00, and the player calculates the $3.90 share as 65%. An evidence-backed act can be checked against its source in the same tab.
- Reject unknown evidence, mismatched quotes, invalid timing and unusable chart values. Model text stays literal. Declining opens nothing.
- Refuse in an Incognito window before asking. The player is an extension page and needs a regular Chrome tab, as Video Grid does.
- Test the approval and transfer from Chat, chapter boundaries, chart and source changes, play, seek, replay, recording, audio, reload and skill scope. Check small and large windows. A fake-model run tests the software only. A separate opt-in live benchmark measures story creation from a real page.
