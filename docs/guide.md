# Using Harness203

[← Back to the README](../README.md)

Everything the panel does, feature by feature.

**Contents:** [The basics](#the-basics) · [Video Grid](#watch-videos-together) · [Hooks](#suggest-a-skill-on-matching-pages) · [Scheduling](#scheduling) · [Getting lists out of a page](#getting-lists-out-of-a-page) · [Routines](#routines-repeating-a-task) · [Skills](#skills-know-how-for-one-kind-of-task) · [Connect an app](#connect-an-app) · [Tavily setup](#connect-tavily) · [Find creators](#find-creators) · [History](#history) · [Memory](#memory) · [Using it responsibly](#using-it-responsibly) · [Words used here](#words-used-here)

## The basics

Open a page you trust and click the Harness203 icon. Review the terms, then
[connect a model](setup.md#5-connect-a-model) to start chatting.

In the Store build, open **Account** to preview [Harness203 Cloud](features/extension-sign-in.md) or sign in to sync your work. You can use Chat without a Cloud account.

In the default source build, **Skip for now** lets you explore Skills, Tools and Hooks before connecting a model.

<img align="right" width="235" height="496" src="images/getting-started.png" alt="Getting started in the Docs tab with six provider shortcuts and Get key links">

### Your first chat

1. **Find your provider.** Open the book icon for **Docs**. Select a provider
   name to open its setup form, or **Get key** to visit its key page.
   To find a provider quickly, type its name in **Filter topics**.
2. **Start with a question.** On an article, ask “What are the three main
   points? Show me the paragraph that supports each one.”
3. **Try a visual task.** Open a chart and type `/look` with a question.
   The eye icon in the model menu marks models that can receive screenshots.
4. **Try a reversible change.** Ask “Make this article easier to read with
   larger text.” Use **Hold to see original** to compare, then select
   **Undo changes**.

To change providers, choose the model name below the message box.
**Settings → Add a provider** opens the same setup form as Docs.

<br clear="right">

**Back** names where you’ll go. From an integration setup, **Back to Tools**
cancels setup and returns to the same place in the list. You can also press
Escape in that form. From a provider, skill or routine editor, Back cancels
the open edit. Choose **Chat** to go straight to the conversation.

| To do this | Do this |
|---|---|
| Ask about the page or change it | Type in the box at the bottom and press Enter |
| Open commands, skills & routines | Click **`/`** (or type `/`) in the message box |
| Ask about just one part | Press **Select area**, click what you want or drag across several things, type your question, press Enter. **Less** and **More** change how much is selected |
| [See several pages at once](#see-several-pages-at-once) | Ask for the pages you want, or describe what you want to follow |
| Compare open pages | Choose **+ Tabs** below the message box or type `/tabs` |
| [Extract data into a table](#getting-lists-out-of-a-page) | Select the table suggestion or ask for specific columns |
| Go to another page | Ask for it, such as "open my orders page" |
| See the page as it was | Use **Hold to see original** |
| [Watch videos together](#watch-videos-together) | Paste 2–12 video links in Chat and ask for Video Grid |
| [Schedule a page check](#scheduling) | Choose **Hooks → New hook → On a schedule** |
| [Run a skill when a page opens](#run-a-skill-automatically) | Choose **New hook** in **Hooks** |
| [Keep a style on one site](#keep-a-style-on-one-site) | Choose **Keep on this site** after a CSS change in Chat |
| Restore the page for this visit | Press **Undo changes** |
| Teach it a task | Press **Routines**, then **Record a new routine** |
| Repeat a task | Press **Routines** and pick one |
| Build a skill | Open **Skills → Skill builder → Use in chat**, describe the task and press **Send**. |
| Switch to another model | Press the model's name in the message box |
| Start over on this website | Press **New chat** |
| Look back at what you asked | Press **History** |

Each thing it does shows as one plain line in the chat, such as "Read the
page" or "Clicked the button 'Buy now'".

Each tab has its own panel and conversation. By default, a chat works on
the tab where you opened it. Use **+ Tabs** to attach up to eight other
tabs. For example, open three pricing pages, attach the other two and ask
“Compare the monthly price and cancellation policy for each plan.” Check
the tab named on an approval before you allow a change.

The conversation follows the original tab as you browse. Closing its panel
stops the run. With History on, you can revisit past questions and answers.

It finds buttons and boxes by the words on them, and waits for the page to
finish changing after each click before it carries on.

**How much it asks.** Choose under the message box:

| Choice | What happens |
|---|---|
| **Ask first** | Asks before it clicks or types. This is how it starts. |
| **Auto** | Clicks, types, searches, and saves pictures and screenshots without asking. It still asks before anything that looks like buying, sending or deleting, before typing into a password or card box, and before going to an address on a new site. Clicking an ordinary link can still take the tab to another site. |
| **Full access** | Asks nothing on the sites you are working with, even to buy, send or delete, or to use a tool server you connected. It still asks before going to a new site. **Allow with Full access** adds the named site to this chat and continues the task. **Allow once** permits just that step. Switching modes or starting a **New chat** clears the list. |

Use Full access only on sites you trust. A page can contain text meant to
mislead the model, and nothing will stop to check with you. A [hook you
created](#suggest-a-skill-on-matching-pages) also runs without asking.

Ordinary links on the same site open without a question. When the model opens
an address that looks like it could take an action, Harness203 shows you the
address and asks first. It also asks before going to a different website
unless you always allow that site or approved it for the routine. If a routine starts
at an address that looks like an action, check **Open … first** only if you
want to go there. Leave it unchecked to run on the current page.

**Fewer questions.** A question can offer more than a single yes:

- **Don't ask again on this site** covers everyday clicks and typing on that one website.
- **Always allow** covers the one thing it names: Google searches, saving pictures, opening a website, or a button such as “Delete draft” on that website. It is not offered for buying, passwords or cards.
- **Allow for this chat** and **Always allow** on a skill or a tool server cover that skill or server.

To undo one, press **Ask again** in **Settings**, or beside the skill under **Skills**. For
a tool server, switch **ask first** back on under **Tools**.

### Make room in a long chat

A model can only read so much at once, and a long chat costs more with each question.
Type `/compact` to shorten it. Your model writes short notes on the earlier part and
carries on from them. Add what matters most: `/compact keep the prices`.

Your own questions are kept, though a very long one is cut at 4,000 characters. Your last
question and its answer stay whole, and so do your tables. The chat on screen does not change.
When a chat gets long, Harness203 does this by itself before your next question and tells you.
Each time uses one extra request to your model. A detail left out of the notes is gone for the
model, so ask it to read the page again if you need it.

### Search without leaving the page

Try “Find five popular government contracting YouTube channels and open each in its own view.” Harness203 can search YouTube directly. It shows you the search terms before sending them, unless you chose Auto, Full access or always allowed that search. The search runs in a temporary tab using your usual website session. Your model receives result links and short excerpts. It can compare subscriber counts where available. The results are a sample and may vary between searches.

You can also ask for videos, Google results or Bing results. No separate search account or API key is needed. If you select the temporary tab, Harness203 stops reading it and leaves it open.

### See several pages at once

On a newspaper homepage, try “I have five minutes before work. Show me
four different sections of this paper at once. Include business and science.”
Your model can pick the other two sections from the site’s links. Check the
addresses and press **Allow** to open the pages in a grid.

You can also say “Keep this stream large and show four other channels from
this page alongside it.” Each view is a separate Chrome window. You can
scroll and browse them independently. You may need to press Play.

Return to the original panel to change the sound. **Focus audio** lets the
last view you selected play sound. Choose **Mute all** for silence or
**Mix audio** to hear several views together. Keep the panel open for
automatic switching.

Press **Show 4 views** to bring a group of four back to the front. **Gather
tabs** brings the pages into the original window with their current mute
settings. You can then use **+ Tabs** to let the model read them.

### Watch videos together

For **Video Grid**, paste two to twelve direct YouTube, TikTok or Instagram video links in Chat and ask “Show these together in one tab.” Review the links and press **Allow**. **Play all** starts YouTube and TikTok videos. Select a title to hear one or choose **Mix audio**. Instagram Reels and posts use their own playback and sound controls.

Keep the grid open and return to the same chat to change it. For example, ask “Put the third video in the center and connect it to the others with lines.” Then try “Move them clockwise one position every ten seconds” or “Undo that last edit.” Choose **Video Workspace** if prompted. The videos stay loaded. The model can check tile sizes, positions and YouTube fader settings without reading the videos.

Edits apply to the most recent grid opened in this chat. You can undo up to 20 edits. Replacing a video clears those edits from the undo history. Starting a new chat leaves the grid open and disconnects it from Chat.

To repeat a single video, paste its link and ask “Show five copies of this video, two seconds apart. Play sound from the first one.” Review the copy count and link, then press **Play all**. By default on wide screens the first of five copies sits between two pairs. Ask for “five equal copies” to give them the same size. On smaller screens it appears first. **Pause all** also pauses upcoming starts. YouTube and TikTok support gaps of up to 60 seconds. If the first player stays idle, press **Play all** again to retry it. Ads, buffering and playback restrictions can affect timing. Instagram needs a manual start for each copy.

**Cinema** removes the tile borders and hides the toolbar during playback. Five copies open in Cinema automatically. Move the pointer to the top edge or tap the handle to bring the toolbar back. Hover over a video or tab to its controls to see the title and replace button. Touch screens keep the title row visible. Select **Cinema** again to restore the regular grid without restarting the videos. Black bars inside a video can remain.

You can mix Instagram Reels, TikToks and YouTube videos. The grid assumes portrait for Reels and TikToks and landscape for YouTube, and adjusts when you replace a video. You can describe the arrangement in the same request. For example, “Put the original on the left and fit the four smaller copies on the right. Start them two seconds apart with sound on the original.” Add “two rows of two” for a specific grouping, or “make each copy smaller” to suggest relative sizes. You can also ask for a placement at the top, bottom, center or right, specify a picture shape such as 4:3, or request a gap in pixels. Choosing a different main tile changes its position and size while keeping the original playback order and audio choice.

For moving videos, paste five links and ask “Keep the first video large in the center. Move the others clockwise one position every ten seconds. Connect them to the center with lines.” **Pause orbit** stops the movement while playback continues. With reduced motion enabled, choose **Resume orbit** to start moving. Four surrounding videos take forty seconds to make one full turn.

You can also request a layered ring. For example, “Overlap the outer videos by 30% and keep the center video in front.” Overlap can hide part of another player. Tile order for playback and sound stays the same.

To rearrange the videos yourself, choose **Arrange** beside the grid’s title. Pick **Grid**, **Left**, **Center**, **Ring**, **Orbit**, **Circle**, **Arc**, **Spiral** or **Scatter**. The videos keep playing and glide to their new places. Hover over a video and choose the star to feature it: it becomes the large or central one and stays featured as you switch layouts. The sound moves to it too, unless you chose **Mix audio** or **Mute all**. A moving scene waits while the pointer is on a video’s title bar, so its buttons hold still. **Undo** steps back through your changes and through edits made from Chat. A layout that cannot work, such as a ring of two videos, is greyed out and says why when you point at it.

When a layout moves, the panel shows a time slider and **Speed**. Drag the slider to place the scene at any moment, with a tick at each stop. Speed runs the motion from a quarter to four times as fast. Neither one seeks, pauses or speeds up the videos. Nothing in the panel asks for approval or is sent to your model, because it only moves tiles in this tab.

The grid adjusts locally as you resize the window. On narrow screens the main video can move above the others and the grid may scroll. To change the layout in place, return to the chat that opened it.

To change one video, hover over it, use Tab to focus its controls, or tap the strip beneath it. Choose the two arrows, paste a new link and press **Replace**. Press Escape or choose **×** to cancel. The other videos keep playing. Replacing a YouTube channel with a TikTok during a fade or at a reduced channel level starts the TikTok muted. Select its title to listen. The provider link marked ↗ opens a separate tab.

You can close Chat while videos play. Each video runs to its own end. Closing or reloading the grid ends the session.

For more control, choose **Video Workspace** in Chat and describe a sequence. You can also ask in plain language. If your model requires a fixed tool list, choose the skill before sending your message. The approval shows the drawing labels and full card contents under **Grid content**. Try one of these prompts with your links.

- “Play these three interviews one at a time in order. When one ends, start the next. Put the current interview in the center with its sound.”
- “Play all four cameras together. Every 15 seconds, move the next playing camera to the center and switch the sound to it.”
- “Start in a grid. After five seconds, take three seconds to form a ring around the second video. Draw an arrow from the second video to the third and label it Detail.”
- “Arrange eight videos in two concentric circles of four. Turn the inner circle clockwise every 15 seconds and the outer circle counterclockwise every 30 seconds. Keep the players upright and loop.”
- “Put a scorecard in the center that says Amber 12 vs Jade 9. Orbit these two YouTube videos around it clockwise. After six seconds of playback, crossfade from the first to the second over three seconds.”
- “Put the videos in a spiral. Slowly expand and contract it every ten seconds. Add a card showing these weekly counts as bars, 12, 20, 15 and 28.”

**Play playlist** starts the first available YouTube or TikTok video. The next starts when the current video ends. The playlist stops after the last one. **Pause all** stops automatic advances. Press **Play playlist** again to resume, or to restart after the last video. If a player blocks a start, press play inside it. After replacing a link, press **Play playlist** to resume automatic advances. Instagram posts use their own controls.

A **spotlight** can put the latest video to start or resume at the center of a ring. It can also rotate through playing videos on a timer that pauses when all videos stop. Ask the same chat to change the interval or turn off the spotlight. You can undo the change without reloading the players.

You can change the lineup from the same chat. Try “Replace video 2 with this link, remove video 3 and add this other camera.” Use the numbers you see before the edit. Chat shows the new links for approval. The other players stay in place and keep their playback positions. Undo can bring back a removed player, which loads paused. A lineup change cancels pending starts.

You can also combine several effects in one prompt.

- “Play these four interviews in order. Each time one starts, bring it to the center, fade in its sound over two seconds, and connect it to the previous speaker.”
- “Every 15 seconds, center the next playing camera and crossfade the sound for three seconds. Highlight whichever title I click.”

Crossfades require YouTube videos. YouTube and TikTok report playback events. Instagram uses its own controls. Choose **Follow signals** in the audio menu to resume automatic sound changes after selecting a different source.

**Pause motion** holds timed animation while playback and spotlight changes continue. **Replay motion** restarts a finished sequence. Motion starts when the grid opens. Playback waits for you. If you prefer reduced motion, the scene waits at its first frame until you press **Resume motion**.

You can add up to four text, bar chart or table cards to a grid of two to twelve videos. Cards show a snapshot. To update a score, ask the same chat to replace the card with the new values. The grid does not poll websites. Lines, arrows, outlines and labels appear behind tiles, so leave room for them. Groups can overlap. Ask for **Follow center** to switch sound when the central video changes in a single ring of YouTube or TikTok videos. Select a title to take over the sound yourself.

When Chat suggests **Show 6 YouTube time-lapses in one tab**, choose it to see six cities in one grid. The shared volume slider adjusts all YouTube players. Chat asks before sending the search and again before opening the selected videos, if it finds suitable results.

For separate windows, choose **Video workspace** from the `/` menu and ask “Find two videos
about growing tomatoes on a balcony and tile them in separate windows.”
Review the proposed addresses. After the views open, use **Play all** or
**Pause all** above the chat box. Some players need a click inside the
video first. **Mute all** silences the tabs. **Unmute** restores the
previous audio mode. A player’s own mute switch still applies.

Choose **Detach** to move these controls into a small window. Leave the
original panel open. Choose **Dock** or close the small window to return
the controls to Chat. Using the controls does not call your model.

### Turn research into a visual explainer

Choose **Visual Explainer** from the slash menu. Try this on a page with a few comparable numbers.

> /visual-explainer Compare the prices on this page in a one-minute narrated story. Show a chart and cite the figures.

Review the script and evidence before opening. The preview starts paused. Choose a chapter or drag the time slider. **Sources** shows the saved passage or table row behind that chapter. Check that the conclusion follows from it. A figure labeled “Illustrative example” is hypothetical.

On a chapter without a chart, choose **Add image or video** to use a PNG, JPEG, WebP or muted MP4 or WebM video. For an audio-only file, use **Add narration**. **Preview voice** is available when Chrome offers an on-device voice. The device voice is for listening only.

**Record** starts at the beginning and includes the picture and captions. For sound, choose **Add narration** first and select an audio file covering the whole presentation. On a Mac with this repository and Node installed, choose **Save script** and run this optional command from the repository to make a timed WAV with your installed voice.

```sh
node scripts/explainer-voice.mjs ~/Downloads/script.json
```

Select the resulting `narration.wav` in **Add narration**. Keep the tab visible until the recording finishes. **Stop recording** or switching tabs ends it early. Choose **Save WebM** before closing or reloading. Local files, playback controls and the source notes panel stay outside the recording, except for the images, footage and audio you selected and the source labels on the picture.

### More things to try on a page

<table>
  <tr>
    <td width="50%" align="left" valign="top">
      <img src="images/examples/reviews.svg" width="384" height="136" alt="Headphones beside a one-star review that mentions a tight fit and a return.">
      <p><b>See why buyers return a product</b></p>
      On a product page, ask “Group one- and two-star reviews by complaint. Which buyers explicitly said they returned the product?”
    </td>
    <td width="50%" align="left" valign="top">
      <img src="images/examples/debug.svg" width="384" height="136" alt="A Save button beside an example request that returned HTTP 422.">
      <p><b>Debug a form that won’t save</b></p>
      Start <code>/watch</code> on your test site and click Save. Ask “Which requests failed when I clicked Save?” Approve access to redacted console and network details to investigate.
    </td>
  </tr>
</table>

| Try this | What happens |
|---|---|
| **Save a screenshot** · `/snap` | Saves what is showing on the page as a PNG in Downloads, in `harness203/screenshots`. It is instant and does not use your model. To save only one part, press **Select area**, click it and press **Snap**. For another part of the page, scroll there first, or say which part, such as `/snap the pricing table`. Your model then finds it and asks before saving. |
| **Security check** · `/watch`, reload, then `/security-check` | On a site you own or may test, review the current page’s headers, cookies, libraries, forms and scripts. The check asks before sharing findings with your model, except in Full access, and never interacts with the page. This is a first check, not a penetration test. |
| **Translate** · “Translate this paragraph.” | Press **Select area**, click the paragraph and choose **Translate**. Press Enter to send. |
| **Read a chart** · “Where do sales dip?” | With **Look** enabled, `/look` sends a screenshot of the visible page to a vision model. In the **Select area** box, it sends only the part you selected. |
| **Edit the page** · “Hide the sidebar.” | Compare with **Hold to see original**. Restore the page with **Undo changes**. |
| **Fill forms** · “Enter these dates for review.” | The agent finds the fields and asks before typing by default. |
| **Inspect a run** · Open its summary below the reply. | See tool calls, timings and reported token usage in the [trace](tracing.md). |

## Suggest a skill on matching pages

Open **Hooks → New hook** to suggest a shortcut or run a task on a matching page. Keep the panel open for page and skill triggers. [Scheduled checks](#scheduling) and [saved styles](#keep-a-style-on-one-site) also work with the panel closed.

**When** is what starts it.

| When | It happens |
| --- | --- |
| **A page opens or reloads** | You visit or reload a page. Clear the checkbox to skip path changes inside a web app |
| **The path changes without a reload** | Only when the site switches views without reloading |
| **A skill finishes** | A skill you choose completes its work |
| [**On a schedule**](#scheduling) | At the times you choose, even with the panel closed |

Under **Do**, choose **A prompt** and type what you want, such as “If this is a job listing, tell me the pay and the deadline”. Or choose a skill from the same menu and add optional instructions. No model is needed to set up a hook this way.

<img src="images/hook-new.png" width="300" height="633" alt="Create a hook for news.example.com, with When, Do, what it covers, Test on this page and Create hook."> <img src="images/hook-test.png" width="300" height="667" alt="The same hook after a test, with the steps that passed, the answer, and the seconds, requests and tokens used.">

**Test on this page** runs the hook once on the page you have open, before you save it. It uses your model. It does the work for real, such as clicking or saving a file, but posts nothing to your destination. It saves no hook, and styles it added are taken off again when you stop the test, change the hook or leave. The answer shows under the button with the seconds, requests to the model and tokens it used. For a prompt you typed, the test builds the hook. It asks you about anything unclear, tries steps on the page, fixes the ones that fail and shows what it built under **How it does this**. To improve it, write what should change and choose **Change it and test again**. Once saved, the hook runs those steps itself. It uses your model only for parts such as a summary, or when the site has changed and a step stops working. Then its activity says so, and another test repairs it. If a change produces no new steps, the editor says the change was not kept. Choosing another page for a schedule means testing again, because the steps were made for the first page.

**Create hook** turns it on for the scope shown in the editor. Your prompt can depend on what a page says. The hook still runs on each matching page. Each run uses your model, unless its steps do the whole job.

To take a screenshot each time, choose **Snap** in the same menu. It saves what is showing to Downloads and uses no model.

A hook has the built-in tools you have in Chat. It can read, click, type, open pages, change the page, take a screenshot and save pictures. **Creating the hook is your yes**: it does what you wrote without asking again, including buying, sending or deleting if your prompt leads there. Write the prompt with that in mind, and use hooks on sites you trust. **It stays on its own site.** To let it use another one, name that site in the prompt, such as “compare the price with shop.example.com”. Sites you say to stay away from, as in “never open shop.example.com or news.example.com”, are not added. The editor lists the sites under **What this hook can do**. Links to anywhere else are refused, and so is adding pictures or styles to a page that load from another website. Hooks you made before this version can still only read and restyle pages. Open one and save it to let it act. It works in its own tab and stops if you leave the page. It cannot notice a change while a page stays open. Sending data to a destination requires a skill that requests it.

**From Chat**, type `/hook` to open Hooks, or send a request with it, such as `/hook Summarize page on pages under /news`. Your model turns the request into a hook once, and the same editor opens filled in for you to check. This sends the request, the current site origin, and enabled skill names and eligibility to your model. Use this for one section of a site, or for a button. Nothing is on until you choose **Create hook**.

**For a button that waits for you**, ask for one: `/hook Show Summarize page and Translate on this site`. On a matching page, choose the button to fill the message box. Add any details and press **Send**. Showing a button uses no model. Skills stay available in the slash menu elsewhere.

**A skill finishes** starts or offers a next step once a turn that used the selected skill finishes successfully. A cancelled or failed turn does not count. The suggestion lasts until a new turn, a new chat or a page change.

<img src="images/hook-shortcut.png" width="300" height="633" alt="Summarize page and Translate on a simulated news page."> <img src="images/hook-follow-up.png" width="300" height="633" alt="Translate appears under Next steps after Summarize page completes.">

These screenshots use a simulated news page. Claude Haiku 5.5 summarized a fictional library announcement in the second example.

## Scheduling

1. Open **Hooks → New hook → On a schedule** and enter the page to check.
2. Pick a repeat interval from one minute to 12 hours, or a time each day, on weekdays or on a specific day of the week.
3. Write a prompt or choose a skill. Check the page, model and allowed actions before you choose **Create hook**. Each scheduled run can use your model and act without asking again.
4. Open **Hooks** to read the result, pause the schedule or change it.

<img src="images/hook-schedule.png" width="300" height="633" alt="Create a hook on a schedule, with the page to open, how often, and what to do."> <img src="images/hook-schedule-result.png" width="300" height="633" alt="The saved hook in the list, with a new result: the price dropped from €59.00 to €49.00.">

- The panel can be closed. Harness203 opens the page in a background tab, does the work and closes the tab. For a screenshot the page comes to the front for a moment. A second tab of its own shows while it works. Close either tab to stop that check. If you go to the site’s tab while it works, or pin it, it is yours and stays open. If you then go to another page or another part of the app in it, the check stops.
- Chrome must be open and the computer awake. A time that passes while the computer sleeps is checked once when it wakes. If Chrome is running with no regular window open, each hook catches up once when you open a regular window. After you save a change to a repeating hook, or resume it, it checks within a minute. If you quit Chrome or it crashes, a repeating hook checks again within a minute of Chrome starting.
- The page opens with your own sign-in to that site. If the site sends it to another site, such as a sign-in page, the check stops and says so. If the site answers with an error, the check fails without using your model. A 404 page is still checked, because some apps work that way.
- Each check can compare up to five earlier results from the same approved setup. A hook with a script uses your model only when a step breaks or something needs judging.
- The toolbar number counts unread results. A hook’s results count as read when its news comes into view in **Hooks**. A check that stops working counts as news once, however often it fails before it works again. Up to ten results stay on your device. For a hook that sends data, one place is reserved for the last successful send. **Check now** runs it at once.

In Chat, ask for it in your own words: `/hook Every morning at nine, check this page and tell me about new notices`.

**To log prices automatically**, open the product page and try `/hook Every hour, log this price`. Or choose **New hook → On a schedule → Log a price**. Choose **Send to** or add a destination. **Test on this page** shows the data the skill prepared. Only **Send this once** delivers the preview. **Create hook** lets future runs send automatically. **Check now** runs the saved hook for real.

The skill chooses what to send and when. By default, Log a price records the first price and changes to price or availability. Batch format includes the page address and title. Rows format sends the fields as a single row. If the connection drops or Chrome closes during a send, Activity says **Delivery unconfirmed**. Check your destination. The same data is not sent again, even after other data went out, until you say how it ended: **It did not arrive. Send it on the next run**, or **It arrived**. New data still goes out. Changing the destination pauses automatic delivery until you review the hook.

**Bring your own skill** with **Do → Add a skill from a file**. Review it in Skills and choose **Keep this skill**. Your draft hook is still there when you go back to Hooks. Importing alone won’t run anything. [Build and test your own hook →](hooks.md)

## Run a skill automatically

In **Hooks**, choose **New hook**, then pick a skill under **Do**. Check the model it will use and choose **Create hook**. Keep this tab’s panel open and reload the page. The answer appears in Chat.

<img src="images/hooks.png" width="300" alt="Hooks for news.example.com: one hook with a button to pause it, when it last ran and View result, and other sites below.">

**Did it work?** Each hook shows its last run: **Ran 2 minutes ago**, **Skipped**, **Could not finish**, **Paused** or **Needs a look**. A value it found, such as a price, stands out, with the earlier value when it changed. Rows it collected appear as a table, with buttons to see them all, copy them, save a CSV file or send them. **All results** lists every one it kept. **View result** goes to the answer while it is still in Chat. Choose the hook to edit it and see its **Activity**, up to ten runs with the reason a run was skipped or failed. Activity stays on your device. Scheduled checks keep their short results. Activity records delivery status without copying the outgoing payload. **Clear activity** removes it, and so does deleting the hook.

Opening the panel on an existing tab does not start a load hook. Returning to a cached page with Back or Forward counts as a load. A section covers its subpages. For example, `/news` covers `/news/story` and leaves `/newsletter` alone. **A page opens or reloads** with its checkbox on covers both opening a page and moving around inside a web app. Choose **The path changes without a reload** for only the second. Scrolling, updated page text, query parameters and jumps to headings do not trigger runs.

**Each automatic run can use model credits.** A follow-up runs in a fresh conversation on the same page. It gets no previous transcript. For skills that need other tabs or connected apps, choose a shortcut and send it in Chat.

**Stop**, in Chat or beside a running hook in **Hooks**, ends that run and keeps the hook on. If data is already on its way, it may still arrive, and Activity shows how it ended. **Pause** beside a hook in **Hooks** stops its current run and future ones. **Resume** starts it again. Checks missed while it was paused are not repeated one by one. **Delete** beside a hook removes it at once, with its results and schedule. Hooks start at most five times a minute, counted for all your tabs together. If a skill, a hook’s prompt or its model changes outside the editor, the hook stops and says **Needs a look**. Open it and save it to approve the new combination. Editing a paused hook leaves it paused. An edit can narrow where a hook applies but never widen it, and never turns a button into something that runs by itself. Make a new hook for that. [Check what ran →](tracing.md#check-a-skill-hook)

## Keep a style on one site

A saved style changes the page now and again on every visit, even with the panel closed. It uses no model after you save it.

1. In Chat, ask for the change: “Use CSS to make the paragraphs larger.” Compare with **Hold to see original**.
2. Choose **Keep on this site** below the message box. You can also ask for the saved style directly: `/hook Use larger paragraphs on this site`.
3. Check the site address. Choose **Whole site**, or **One section** to limit it to a path. For example, `/news` includes `/news/story` and leaves `/newsletter` alone.
4. Choose **Save and apply**. Look for **Applied to this page** in Hooks. Reload the article to see it again.

Text and HTML edits stay temporary.

<img src="images/keep-style.png" width="300" alt="A style for the /news section of news.example.com, with the CSS and Save and apply button visible.">

**Write your own CSS** in the same window. Remove imports and resource links before saving. For image sets, use simple gradients. Harness203 rejects variables, conditional expressions and custom functions that could supply an image address.

**Keep a skill’s style without running the model again.** If an automatic skill changed the page’s appearance, choose **Keep on this site**. Review the site or section. If you narrow the style to one section, a site-wide skill stays on by default. To stop the skill across its original scope, check **Turn off automatic runs** and choose **Save style**. Chrome reuses the CSS even when the panel is closed. The skill stays available in Chat.

[See the save dialog](images/keep-skill-style.png). If you still want the skill to run on each matching visit, clear its checkbox. Those runs can use model credits. Choose **Manage hooks** in the confirmation to review what’s on or off.

**Undo changes** keeps the style off until you reload or move to a different path. Jumping to a heading or changing only the query string preserves Undo. Open **Hooks** to edit, turn off or delete a hook for future visits. [Check which style ran →](tracing.md#check-a-saved-style)

## Getting lists out of a page

On a store page, select **Extract these 6 products into a table** to get
one row per product. The Chat suggestion changes with the page. It can name products, job listings or stories.

The count reflects the rows Harness203 detected when Chat opened. The
extraction tool copies fields directly from the page and can collect more
rows as the page scrolls. Check the result against the page before
exporting, especially when the page has several lists.

You can always name the list and columns yourself, even when there’s no
table suggestion. Try “Make a table of the search results with product
name, price and rating. Leave missing prices blank.”

**Combine pages or tabs.** Try “Collect product names and prices from the
first three pages in one table.” If the pages are already open, attach the
other tabs with **+ Tabs** and ask for one table across the tabs. Later in
the same chat, try “Add this page to the same table.” The original card
updates in place. [See two pages combined in one table](images/append-rows.png).

Each earlier row can match one incoming row with the same original values.
For example, if the table has one coffee and the next page lists two
identical coffees, the table ends up with two. For separate orders that
look alike, include the order line ID so all three stay distinct.

**View the full table.** On a table card, choose **View table** or **View all**
with the row count. The table opens in a separate Chrome window.

1. Use **Search all columns** to show only matching rows. Select a column
   heading to sort by that column. Select it again to reverse the order.
2. Use **Previous** and **Next** when there is more than one page of results.
3. Choose **Copy** to paste into a spreadsheet, or **CSV** to download a file.
   Both include every matching row in the current sort order, not just the
   page you are on. Clear the search to export all rows.

[See the full table with a search applied](images/table-search.png).

Use the buttons on the card to take the full results with you.

- **Copy**, to paste straight into a spreadsheet.
- **CSV**, to download a file that any spreadsheet app opens.
- **Send** opens the [Google Sheets export](#save-a-table-to-google-sheets) or sends to a configured webhook. A single webhook with no Sheets connection receives the table immediately.

The model can also make a table of its own results, or show a formatted card
(such as a preview) in the chat, with a button to copy its HTML. It can add
columns of its own to a table, such as a verdict per row. They appear in the same table, and Copy, CSV and Send include them.

## Routines: repeating a task

1. Go to the page where the task starts. Press **Routines**, then **Record a
   new routine**.
2. Do the steps yourself: click, type, choose from menus. A marker on the page
   shows that recording is on.
3. Press **Finish**. Harness203 names the routine and writes your steps out in
   plain words.
4. Read the steps, change anything you like, and press **Save routine**.

To repeat it, press **Routines** and pick it. A card asks for your go-ahead. If
a step has a blank, such as `<search term>`, the card has a box for it, already
filled with what you used last time. If you are on a different page from where
the routine starts, it offers to open that page first. It then carries out the
steps, stopping to ask only before buying, sending or deleting.

Steps worded the way they were recorded are repeated by Harness203 itself,
without the model, so a run is quick and costs nothing. If you rewrite a step
in your own words, or a button can no longer be found, the model takes over
from that step.

To give a routine to someone else, press **Share** beside it in Settings; it
is saved as a file, without the values you typed on your own runs. **Add a
routine from a file** shows someone else's routine for you to read before you
keep it.

What you type into password and payment boxes is never recorded.

## Skills: know-how for one kind of task

A skill teaches the model how to repeat a task. Open **Skills** and choose
**Use in chat**. If a connection is missing, choose a service on the skill
first. For example, Find creators works with either Firecrawl or Tavily.

Your draft stays in the message box. In a new chat, you can pick an example
for Find creators or Skill builder and edit it. Remove the skill with **×**
to keep just your message. **Send** allows the selected skill and its listed
services for that turn. Clicks, typing and sensitive actions still follow
your usual approval rules.

You can also ask in plain words. When the model suggests a matching skill,
its approval card names the services it can use.

**Inspect a skill.** Open **Skills** and select the folder below the
description, such as **find-creators/**. Select a file to read it. Start
with `SKILL.md` for the header and instructions. In Find creators, open
`scripts/` for the JavaScript helpers, `references/` for the market guide
and `assets/panel.json` for the card layout. You can open several files at
once. Reading them runs no code and uses no model or search credits.

Skills you create in chat or import have one `SKILL.md`. Its preview matches
the download, including any layout in the header. **View instructions**
opens just the steps the model follows.

**[Build a skill](skills.md)** with the built-in Skill Builder. Follow the recipe example to create ingredient cards, test the skill on another page and share it as a `SKILL.md` file.

**Start a skill or a routine by name:** click **`/`** (or type `/`) in the
message box. A grouped menu appears with **Commands** (**Feedback**, **New
chat**, **Look**, **Select area**, **Model**, **Save a screenshot**), **Skills**, and **Routines**;
keep typing to narrow it and press Enter to run one. Tab fills the name in so
you can add more after it, such as `/skill-builder a skill for tidying recipes`.
Typing a skill's name counts as your go-ahead for that request.

**Feedback:** `/feedback` followed by what went well or badly saves your note
on this device, tied to the record of the chat it is about. Nothing is sent
anywhere; download it with the traces under Settings.

**Start a skill on part of a page:** press **Select area**, click an item
or drag across several, then press **Skills ▾** in the box that opens and pick one. Picking it counts as your go-ahead
for that request.

A skill can name a tool server as optional. It still works without it.

**Skills**, at the top of the panel, lists every skill, with the tool servers it needs and whether they
are connected. You can switch any skill off. **Add or update a skill from a file** takes
a `SKILL.md` file and shows it to you in full before you keep it; only keep
skills from people you trust.

## Connect an app

Open **Tools** and search by app or task. Select **Set up** to see what the app needs. Browsing the list is local. You can also choose **Custom MCP** to paste the setup for an HTTP tool server, or **Manage webhook destinations** to configure table delivery.

| Task | App | How to connect |
|---|---|---|
| Search the web | [Tavily](#connect-tavily) | Sign in or paste an API key |
| Find similar sites and sources | [Exa](https://exa.ai/mcp) | Try limited access or use an API key |
| Search the web, scrape pages and parse files | [Firecrawl](#connect-firecrawl) | Use without a key, sign in or paste an API key |
| Find sales leads | [Apollo](https://docs.apollo.io/docs/apollo-mcp) | Sign in or use an API key. Apollo requires model training to be off in your AI account |
| Enrich leads | [Clay](https://university.clay.com/docs/connect-to-clay-mcp) | Sign in to a workspace |
| Run campaigns | [Instantly](https://help.instantly.ai/en/articles/12980002-instantly-mcp-model-context-protocol) | Sign in or use an API key on an eligible plan |
| Search, read and append notes | [Notion](#connect-notion) | Use a Notion API token |
| Edit docs and sheets | [Google Docs](https://developers.google.com/workspace/docs/api/guides/configure-mcp-server), [Google Sheets](https://developers.google.com/workspace/sheets/api/guides/configure-mcp-server) | [Connect each app separately](#connect-google-docs-or-sheets). [Source builds need a Google client ID](../DEVELOPMENT.md#google-sign-in). |
| Query a database | [Supabase](https://supabase.com/docs/guides/ai-tools/mcp) | Supply a project reference and a personal access token. The preset requests read-only access |

The table lists the setup options in the extension. [Live account checks are still in progress](https://github.com/mathaix/harness203/issues/39). For example, an inactive Apollo workspace needs API access restored by Apollo support before you can reconnect. Expand **Technical details** when available to see the server’s message.

Open **Connected** to inspect the tools an app offers. Keep **Ask first** on to review requests. Check the servers a skill will use before approving it. Searches and enrichment may cost credits, and campaign tools can send real messages. **Disconnect** clears the local sign-in. To revoke the authorization itself, use the app's security settings.

## Connect Firecrawl

Open **Tools → Firecrawl → Set up**. Choose **Use without a key** to search the web, read a public page or parse a document within daily limits. For site crawling and other tools on your plan, choose **Sign in with Firecrawl** or paste an API key and select **Connect with key**. These calls can use Firecrawl credits. [Firecrawl setup guide](https://docs.firecrawl.dev/mcp-server)

In Chat, try “Use Firecrawl to read https://example.com/ and tell me what this domain is for.” Check the URL and the purpose of the request on the approval card. Firecrawl fetches the public page from its own servers. It cannot see your signed-in tab.

For a public PDF, give Firecrawl the link and ask it to scrape the document. The separate Parse tool requires a Firecrawl upload reference. Harness203 does not upload local files to Firecrawl.

If an older connection reports an access error, choose **Edit → Use without a key** to reconnect. Expand **Connected** to check which tools are available. With `firecrawl_search` and `firecrawl_scrape` available, you can [run Find creators](#find-creators).

## Connect Tavily

Open **Tools → Tavily → Set up**. If Tavily already appears under connected apps, open that connection to check its tools.

<table>
  <tr>
    <td width="300" valign="top"><a href="images/tavily-setup.png"><img src="images/tavily-setup.png" width="100%" alt="Tavily connection screen with a sign-in button, a link to get a key and a Connect with key button."></a></td>
    <td valign="top">
      <p><b>Sign in.</b> Select <b>Sign in with Tavily</b> and complete authorization in the window Chrome opens.</p>
      <p><b>Or use a key.</b> Open the <a href="https://app.tavily.com/">Tavily dashboard</a>. Copy your API key into the <b>Tavily key</b> field and select <b>Connect with key</b>. Keep keys out of Chat.</p>
    </td>
  </tr>
</table>

Check that the connection offers `tavily_search` and `tavily_extract`. You can now [run Find creators](#find-creators).

Tavily receives public search queries and links. Searches and page extracts can use credits. [Tavily’s MCP documentation](https://docs.tavily.com/documentation/mcp) describes the available tools.

## Connect Notion

[Preview the token setup screen](images/notion-setup.png)

Harness203 connects directly to Notion with a token. If you previously saw **Invalid Origin**, you can switch the saved connection in place.

1. In **Tools → Notion**, choose **Use API token** on the failed connection, or **Set up** for a new one.
2. Open [Notion’s token settings](https://www.notion.so/developers/tokens). Choose **New token**, name it and select the **Notion API** capability. Choose the workspace if prompted. A personal token acts with your access. For narrower access, use an internal connection token and share only the pages you need with that connection.
3. Paste the token into **Notion API token** and choose **Connect with token**. Keep it out of chat. Harness203 checks it before replacing a saved sign-in. A failed test keeps the previous connection.
4. Try “Find my Notion page called Field notes and summarize it.” The direct connection can search titles, read the first 16,000 characters of a page and append a plain-text paragraph of up to 2,000 characters. Appending asks for approval, except in Full access.

A successful switch removes the old sign-in from this browser. You can revoke the old MCP authorization separately in Notion.

## Connect Google Docs or Sheets

In **Tools**, choose **Set up** for the app you need. **Sign in with Google**
asks for permission to read and edit documents or spreadsheets in your account.
Connect the other app separately. **Ask first** controls the agent’s use of
the tools. To revoke Google access, visit [Google Account connections](https://myaccount.google.com/connections).

If you see **How to enable Google sign-in**, this build lacks a registered
client ID. Expand the instructions for the extension ID and setup links.
If you use a temporary access token, replace it under **Edit** when it expires.

## Save a table to Google Sheets

1. Connect Google Sheets in **Tools**. Use a blank sheet tab or one with the same column headings in the same order.
2. On a result table, choose **Send → Google Sheets**. Paste the spreadsheet URL and type the exact tab name.
3. Choose **Read sheet & compare**. The panel reads the tab and previews the new rows. It skips exact matching links using the first available column in this order — Profile, Source URL, URL, Link, Source. Rows without links are kept.
4. Review the columns and values. **Append** adds the previewed rows and leaves existing rows alone. Choose **Open spreadsheet** to check the result. On a later run, compare against the same tab to skip links already saved.

## Find creators

Connect [Firecrawl](#connect-firecrawl), [Tavily](#connect-tavily) or both in **Tools**, then open a page for the product, service or place you want to promote. To start without a key, choose **Firecrawl → Set up → Use without a key**.

<table>
  <tr>
    <td width="225" valign="top"><a href="images/run-skill.png"><img src="images/run-skill.png" width="100%" alt="Typing /find in Chat highlights Find creators in the Skills menu."></a></td>
    <td valign="top">
      <p><b>Start in Chat.</b> Type <code>/find</code> and select <b>Find creators</b> to use the current page. To give a specific goal, type the full command with your request and press Enter.</p>
      <p><b>Example</b></p>
      <p><code>/find-creators</code> Find travel creators who help couples in Los Angeles plan weekend trips to this Joshua Tree rental. Look for questions about prices or availability.</p>
      <p><a href="workflows/find-creators.md">See the bakery example and read a sample card</a></p>
    </td>
  </tr>
</table>

### How the search works

The skill explains which customers it will search for and why. You can specify a market, language, platform, post format, follower range or number of creators. If you have a creator in mind, share their public profile and say what you like about their work.

With an example post open, try `/find-creators Find Instagram accounts under 10,000 followers that make Spanish-language carousels like this one. Look for weekend trips from LA to Joshua Tree with a cost breakdown.`

With both services connected, the skill asks Tavily for social posts and Firecrawl for independent guides, bylines and creator websites. With one service, it uses that service for both tasks. It merges duplicate leads and checks public profiles and posts. It looks for
specific signs of customer interest, such as questions about reservations.
Likes alone cannot tell you whether someone intends to visit. A location tag identifies a place in a post. To confirm where followers live, check the creator’s aggregate audience data.

A run shares ten search attempts across services, with up to three in flight. Tavily can extract two batches of up to eight public links each. Firecrawl can scrape up to four individual pages. Searches and page reads can use credits or count toward daily limits.
If a search times out, the model can try it once more within that budget.
Other searches can still finish. An account, quota or rate-limit error
stops requests to that service. The other connected service can continue within the remaining budget.
Each search can return up to 20 results. The skill aims for **20 distinct creators** across the searches. It shows the first leads while it checks more profiles and posts. The number of good matches varies.

**Read the cards.** Use **Creators**, **Partners** or **Excluded** to
filter the list. Expand **Evidence and next steps** to see what still
needs checking. A link built from a handle can help you find a profile.
It does not establish who wrote a post. Check the bio, posts and contact
source before reaching out. The skill does not contact people for you.

**Narrow the results.** Open **Filters** to search by name, market, format or language. Choose a platform, set a follower range, or keep creators with a public contact or signs of interest on two or more posts. A follower range hides accounts with unknown counts. **Clear filters** restores them.

**Compare creators.** With at least two creators visible, select **Compare**. Choose up to three accounts. Look at the sample size, what people asked and whether the posts fit your market. [See how to interpret the numbers](workflows/find-creators.md#compare-creators).

**Check the export.** The table includes creators with a market, a usable
post sample and at least two supporting post links. Filters only change which cards you see. The export includes every qualifying creator. A card may still say
audience interest is unconfirmed if comments were unavailable. Keep that
distinction in mind when choosing whom to contact.

Public previews load automatically from supported social sites and their
image hosts. **Cancel loading photos** stops pending previews. Initials
stand in for missing pictures. See the [privacy policy](../PRIVACY.md#skills)
and the [matching criteria](features/find-creators.md#4-verify-audience-fit).

## History

**History** lists every question you asked, with the page, what came back and
the steps taken. You can search it and download it as a file.

Only pages where you asked something are listed, not everything you browse.
You can remove entries, clear the list, or switch history off in Settings.

## Memory

Harness203 keeps short notes that carry over between chats: what worked on a
site ("the guest list only loads as you scroll") and what you prefer ("keep
answers short").

- When a site note appears in chat, the task keeps running. Check the website
  and the text, then choose **Save for this site** to use it there next time.
  You can **Dismiss** it or ignore it. After saving, **Undo** removes the note.
  [See a suggested site note](images/site-note.png).
- A note meant for every website is shown to you first for approval.
- Settings lists every note. You can remove them, add your own, or switch
  memory off.

Changes take effect with your next message, even in the same chat. Removing
a note leaves earlier messages and saved traces intact. It cannot recall
requests already sent to your model provider.

## Using it responsibly

- It can read anything you can see when logged in. That does not make it yours
  to collect. Follow each website's rules, and privacy law where you live,
  before gathering or storing other people's details.
- It is not built to give an unfair edge in live competition against other
  people, and the model is told not to help with that.

## Words used here

| Word | Meaning |
|---|---|
| **LLM, model** | The AI that reads your message and writes the reply. Claude and GPT are models. |
| **Provider** | The company or app that runs the model. |
| **Key** | A code, like a password, that lets Harness203 use your account with a provider. |
| **Extension** | An add-on for Chrome. |
| **Side panel** | The strip at the side of the Chrome window where Harness203 lives. |
| **Routine** | A task you showed once, saved so it can be repeated. |
| **Skill** | Instructions that teach the model one kind of task, such as comparing products. |
| **Tool** | A function the model can call, such as `read_text` to read the page or `click` to press a button. |
| **MCP server** | A service that provides tools through the Model Context Protocol. For example, Tavily provides tools for web search and page extraction. Connect it in **Tools**. |
