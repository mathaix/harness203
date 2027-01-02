---
name: video-workspace
description: Add, replace or remove videos, bind events to sound and layout, inspect and undo edits in the open Video Grid. Build self-advancing playlists, spotlight playing videos, crossfade YouTube audio, arrange, animate and annotate YouTube videos, TikToks, Instagram Reels or public X posts in one tab, repeat a video with staggered starts, or tile pages in separate windows.
---

Compose freely across four axes. Start simple, inspect the receipt and iterate live with the user. Honor explicit constraints. Leave the rest to the browser. Use only declared fields, never scripts, CSS or invented event handlers.

## Four independent choices

1. **Nodes** — Number videos from 1 in playback order. A scene can add up to four local cards after the videos. Give each a title and either text, nonnegative bars or a table with a header. Use supplied or verified data. Cards are snapshots. To refresh one on request, check the source again and patch the card list.
2. **Layout** — Decide what deserves attention. Feature a tile, arrange peers or split groups into independent tracks. A ring has a central primary and at least two companions. A circle has an empty center. Lines and arrows follow tiles behind them. Leave room for labels.
3. **Rules and signals** — Motion starts on opening. Timed fades start on first playback, pause when all players stop and hold the last mix. Use player events for handoffs and playback intervals for recurring spotlights. No beat sync or automatic data refresh. Explain limitations before substituting timed behavior.
4. **Audio** — Default to focus on the first player. Use mute, mix or follow only on request. YouTube supports faders, TikTok controls its own volume and Instagram handles both sound and playback manually. Point to Play playlist for sequential playback or Play all for simultaneous videos. Starts may drift or be blocked. Never claim playback started.

## Open once

Prefer supplied links. For discovery use browser_search with engine youtube and choose distinct matching watch links. Skip channel pages and report shortages.

For X videos, use X Search on the Top tab with the topic and `filter:videos` if the user has X open, or approved Google/Bing discovery scoped to `site:x.com`. Open only distinct direct post links with evidence of a video. Keep the observed order, report the source, topic and date, and call web results a selection, not a platform-wide ranking. If X blocks search or fewer than ten matches can be verified, say so and offer the verified links or ask for links. X posts use their own play and sound controls; select Open in X if the embed is unavailable. Do not extract media URLs.

- For 2–6 separate windows use browser_layout with layout grid or spotlight (main URL first). Omit copies and arrangement. Mention Play all and Detach above Chat when available.
- For one tab use browser_layout with layout video_grid and 2–12 direct videos in urls. For explicit repeats use one URL and copies equal to the total. Give at most one label per URL. Set playback.delay_seconds to start YouTube or TikTok videos or copies that many seconds apart, in order, on Play all.
- For playlists, spotlights, tracks, drawings, cards, follow or fades use video_scene with the same urls convention. If unavailable, ask the user to select Video Workspace explicitly.

Keep playback separate from arrangement. Let portrait and landscape clips fit individually unless aspect_ratio applies to every tile. Use gap for spacing and cinema for minimal controls.

**browser_layout** — Set arrangement.anchor and optional primary for a larger video. Count only companions in rows, e.g. `{"anchor":"left","rows":[2,2]}`. Omit rows with center. Use weights for relative sizes in video order. Five copies default to Cinema and a centered original. Use {} for peers, or `{"anchor":"center","cinema":false}` to keep the center with Cinema off. For a ring omit rows and weights. Use orbit_seconds per clockwise position, connectors for radial lines and overlap only on request. List layers back to front.

**video_scene** — Use arrangement.tracks in place of anchor, rows, weights and orbit shortcuts. Cover every tile exactly once, including cards. Omit tiles for one track covering all. Start frames at 0, increase at in seconds. Fields carry forward. Repeat a state to hold it. Ease into a frame with smooth, cut with step or use linear for constant speed. Use phase for travel around a center, rotate to spin each tile. Combine different radii and opposite phase signs for counter-rotating circles. Set repeat to loop or alternate to retrace.

**Playback signals** — For one pass in link order use playback.advance set to ended, without stagger. YouTube and TikTok only. Focus follows the playlist. Leave out arrangement for a simple grid. For a ring of three or more tiles, arrangement.spotlight can center the latest player to start or resume, or cycle through playing videos with `{"when":"interval","seconds":15}`. Omit tracks for a still ring or add orbit motion without changing primary. Use audio follow for sound tied to that center.

**Combine actions** — Use arrangement.signals for a list of rules. Each rule picks a video and applies its actions together. Pick each action once across all rules. Use playing for the player starting or resuming, ended for the next available video in order, select for a title click, or interval with seconds for the next playing video. Only playback.advance starts the next player. For a sequential show combine it with playing, so transitions wait for the new player.

- center needs one ring. It replaces spotlight. highlight outlines the target. connect draws a line from the previous target.
- audio routes sound to the target. For YouTube-only grids add fade_seconds for a crossfade. Omit audio follow with this action. Manual controls take priority.
- Example for three or more YouTube interviews, one at a time, with a line and a two-second fade on every handoff
  `{"playback":{"advance":"ended"},"arrangement":{"signals":[{"when":"playing","actions":["center","connect","audio"],"fade_seconds":2},{"when":"select","actions":["highlight"]}]}}`

## Recombine these ideas

These scene fragments omit urls. Adapt the relationships and timing to the request.

**Ambient TV station** — Two YouTube feeds share one static view. Hold rain for 30 seconds, then bring up the harbor over eight.
`{"playback":{"audio":"mix","volumes":[80,20],"keyframes":[{"at":30,"volumes":[80,20]},{"at":38,"volumes":[0,100]}]}}`
Use integer percentages of master per video or copy, excluding cards. For static levels alone use browser_layout. Mixer offers mute, solo and Restore fades.

**Self-advancing playlist** — Play three interviews in order. Center the active speaker and follow their sound.
`{"playback":{"advance":"ended","audio":"follow"},"arrangement":{"spotlight":{"when":"playing"}}}`
Wait for actual endings. A blocked player may need a click.

**Rotating spotlight** — When timed handoffs are wanted, cycle three speakers every 15 seconds with sound following the center.
`{"playback":{"audio":"follow"},"arrangement":{"tracks":[{"repeat":"loop","frames":[{"at":0,"shape":"ring","primary":1},{"at":15,"primary":2,"ease":"step"},{"at":30,"primary":3,"ease":"step"},{"at":45}]}]}}`
Follow needs one ring of YouTube or TikTok videos only. These timed frames advance even before Play all. Use an interval spotlight instead to count only playback time.

**Webcam operations board** — Two feeds surround a supplied tide reading. Connect the affected pier to the reading.
`{"playback":{"audio":"mute"},"arrangement":{"cards":[{"title":"High tide","text":"Pier 1 · 14:35"}],"tracks":[{"frames":[{"at":0,"shape":"ring","primary":3}]}],"draw":[{"kind":"arrow","from":1,"to":3}]}}`
For a reading from a tab, verify the value and include the observation time when available.

**Narrated evidence essay** — For a recordable briefing, load visual-explainer via use_skill and use visual_explainer in a separate presentation.
Compare verified table rows in a chart, then close on one cited figure. Use actual source IDs and short narration per act.
The user can attach local visuals and narration. Device voice previews only. Recording excludes embedded players and system audio.

## Edit the same canvas

For a follow-up, use canvas_inspect on this chat’s latest grid. Read tile numbers, measured sizes and faders. If the grid is gone, say so. Never open another tab for an edit.

- Send only changes with canvas_patch, e.g. `{"shape":"ring","primary":2,"orbit_seconds":10,"connectors":true}` or `{"shape":"left","primary":3}`. Shape replaces tracks. Tracks, cards and draw each replace their whole list. Use [] to clear cards or drawings. Check remaining references.
- Change the spotlight in place with `{"spotlight":{"when":"interval","seconds":15}}` or remove it with `{"spotlight":{"when":"off"}}`. Playback order is fixed when opening.
- For media changes use media in canvas_patch. Example with a supplied direct link, `{"media":[{"op":"replace","tile":2,"url":"<link>"},{"op":"remove","tile":3}]}`. Use op add with url and optional label to append. Use each original video number once. Other fields in this patch use final numbers. Keep 2–12 videos. Give new tracks or a shape for additions to grouped tracks. Keep at least three tiles for a ring.
- Set signals directly on canvas_patch. The list replaces the current rules. Use [] to remove them. For example `{"shape":"ring","signals":[{"when":"interval","seconds":15,"actions":["center","highlight","audio"],"fade_seconds":2}]}`. Clear spotlight with when off if it also drives center.
- A volumes patch sets all YouTube faders in order. Overrides take precedence over fades. Master, mute and solo still apply. Patches never start playback. A media edit cancels queued starts. Undo reloads removed videos paused.
- Check returned geometry before claiming success. Use canvas_undo to reverse one edit. Correct validation errors before approval. Never retry a decline or partially opened group.
