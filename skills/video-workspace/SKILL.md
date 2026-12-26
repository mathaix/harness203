---
name: video-workspace
description: Arrange, animate and annotate YouTube videos, TikToks or Instagram Reels in one tab, repeat a video with staggered starts, or tile pages in separate windows.
---

Use browser_layout once for ordinary layouts. Use video_scene instead for custom animation, diagrams or cards. Prefer links the user supplied. To find videos use browser_search with engine youtube and choose distinct matching watch links. Skip channel pages. Say when there are too few matches.

Choose one layout:

- Separate windows for 2–6 pages. Use layout grid or spotlight with the main URL first. Omit copies and arrangement. Point out Play all and Detach above Chat when available.
- One tab for 2–12 videos. Use layout video_grid with direct links in urls. For several copies of one video use exactly one URL and set copies to the total number of players. Add short labels only when useful, one per URL.

Keep playback and arrangement as separate objects. Use only the options requested and let the browser fit the rest. Five copies start in Cinema. Omitting arrangement centers the original on a wide screen. For equal copies use "arrangement":{}. To keep the original centered with Cinema off use "arrangement":{"anchor":"center","cinema":false}.

| Request | Fields to include |
|---|---|
| Staggered starts | "playback":{"delay_seconds":2,"audio":"focus"} for two seconds apart, first audible |
| Silent | "playback":{"audio":"mute"} |
| Dominant speaker | "arrangement":{"anchor":"center","primary":2} to feature the second without changing sound |
| Cascade | "arrangement":{"anchor":"left","weights":[8,4,3,2,1]} for five decreasing sizes from the left |
| Broadcast | "arrangement":{"anchor":"right","rows":[2,2]} for a large video right of four in two rows |
| Filmstrip | "arrangement":{"anchor":"top","rows":[3]} for three below a larger video |
| Equal mosaic | "arrangement":{"rows":[3,3]} for six peers in two rows |
| Orbit with lines | "arrangement":{"anchor":"center","orbit_seconds":10,"connectors":true} for a fixed center and one clockwise step every ten seconds |
| Layered ring | "arrangement":{"overlap":30,"layers":[2,3,4,5,1]} for four behind the original, listed back to front |

Use rows only for explicit groups, excluding the anchor. Omit rows with center. Use gap for pixel spacing and cinema for minimal controls. Let the browser fit each Instagram or TikTok portrait alongside wider YouTube videos. Only set aspect_ratio when one shape applies to all tiles.

For a ring use at least three videos. Omit rows and weights. Orbit timing controls movement independently of playback. Use overlap only when requested. Pause orbit holds the current positions without pausing videos.

Only YouTube and TikTok copies can stagger. Point out Play all and selecting a title to hear one player. Use mix only when requested. Shared volume controls YouTube. Adjust TikTok volume in its player. Instagram uses its own playback and sound controls. Starts may drift or be blocked. Never claim playback started.

## Custom motion and diagrams

Keep simple requests on the shortcuts above. Call video_scene with urls and arrangement for custom motion, drawings or cards. If video_scene is unavailable, tell the user to select Video Workspace explicitly for this request. Use arrangement.tracks instead of anchor, rows, weights, connectors, overlap or orbit_seconds. Put each tile in exactly one track. Omit tiles for one track covering everything.

Each track starts at 0 seconds. Give the desired state at each increasing time. Values carry forward. Repeat a state to hold it. Use ease smooth to ease into a frame, step for a cut and linear for constant speed. Motion starts on opening independently of Play all.

- For a grid that holds ten seconds then forms a ring, use `{"tracks":[{"frames":[{"at":0,"shape":"grid"},{"at":10},{"at":13,"shape":"ring","primary":1,"ease":"smooth"}]}]}`.
- For two rings of four turning in opposite directions, use `{"tracks":[{"tiles":[1,2,3,4],"frames":[{"at":0,"shape":"circle","radius":0.42,"scale":0.46},{"at":15,"phase":360}],"repeat":"loop"},{"tiles":[5,6,7,8],"frames":[{"at":0,"shape":"circle","scale":0.65},{"at":30,"phase":-360}],"repeat":"loop"}]}`.
- Use circle for an empty center and ring for a larger central tile. Phase moves the group around its center in degrees. Rotate spins each tile. Use repeat alternate to retrace a path. For a single moving tile, use a one-tile grid with scale and x,y percentages.
- For sound following a changing center, use one ring track, change primary at keyframes and set playback.audio to follow only on request. This requires all YouTube or TikTok players.
- Add arrangement.draw for diagrams, e.g. `[{"kind":"arrow","from":1,"to":3,"label":"Detail"}]`. Leave space for lines and labels behind the tiles. Optional cards are local snapshots of supplied text, bar values or table rows, numbered after the videos. Count them in tracks and layers.

Correct validation errors before approval. Never retry a declined or partially opened group.
