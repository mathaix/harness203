# Hooks

[← Back to the README](../README.md)

A hook does something for you when you open a page you’ve chosen. You say **when** and **what**. For example, offer a summary whenever you open a news site.

| A hook can | Panel open? | Uses AI credits? |
|---|---|---|
| [Offer Summarize page](#offer-a-summary-on-a-news-site) above the message box when you open a news site | Yes | Only when you send it |
| [Summarize an article](#get-a-summary-when-an-article-opens) as soon as it opens | Yes | Yes, on every run |
| [Make small text bigger](#make-small-text-bigger-on-every-visit) every time you visit | No | No |

If you describe a hook in your own words, your model also gets one request to set it up.

Start with a suggestion. It costs nothing to show, and nothing runs until you press Send.

<a id="suggest-a-skill"></a>

## Offer a summary on a news site

1. Open **Hooks**, the lightning icon at the top of the panel.
2. Fill in both boxes, or choose **On a news site** to try this example.
   - **When:** A New York Times page loads
   - **Do:** Suggest Summarize page and Translate
3. Choose **Review hook**. Check the site and the action, then choose **Save hook**.
4. Open a page on that site. Pick a shortcut above the message box, add any details and press **Send**.

<img src="images/hooks.png" width="300" alt="The When and Do boxes filled in with the New York Times example."> <img src="images/hook-shortcut.png" width="300" alt="Summarize page and Translate offered above the message box on a sample news page.">

**Offer Translate after a summary.** You can also suggest a skill when another one finishes. Use “Summarize page finishes on this site” for **When** and “Suggest Translate” for **Do**.

**From Chat.** Type `/hook` and your request, such as `/hook Suggest Translate on this site`. You get the same review before anything is saved.

**Without a model.** Choose **More ways to create a hook → Choose a skill manually**.

**With your own skill.** [Build it](skills.md) or import a `SKILL.md` file first, then name it under **Do**. Saving a skill doesn’t run it.

<a id="run-a-skill-automatically"></a>

## Get a summary when an article opens

1. In **Hooks**, enter “An article loads under /news on this site” for **When** and “Run Summarize page automatically” for **Do**.
2. Choose **Review hook**. Check the site, the skill’s instructions and the model that will receive the page.
3. Choose **Enable automatic run**.
4. Keep the panel open and reload the page. Choose **View in Chat** to read the result.

An automatic run can only read the page and change how it looks. It can’t click, type, open other tabs or use connected apps. For a skill that needs those, suggest it instead.

**Every run can send page text to your AI provider and use credits.** Only use automatic runs on sites you trust. Harness203 starts at most five runs a minute in each panel. Press **Stop** in Chat to end a run.

<a id="keep-a-style"></a>

## Make small text bigger on every visit

1. Open an article. In **Hooks**, choose **More ways to create a hook → Try larger text**.
2. Choose **Whole site** or **One section**.
3. Choose **Save and apply**. The style comes back each time you visit.

<img src="images/keep-style.png" width="300" alt="A larger paragraphs style set to the news section of a sample site, with Save and apply.">

You can also ask in Chat, for example “Use CSS to hide the sidebar.” If you like the result, choose **Keep on this site** below the message box. Only style changes can be kept. Changes to the words on a page are temporary.

**Reuse a change without paying again.** If an automatic skill changes how a page looks, choose **Keep on this site** and leave **Turn off automatic runs** checked. Chrome then reuses the style without calling your AI provider.

**Undo changes** removes the style until you reload or open another page.

## Choose where a hook works

A hook works on one site. You can limit it to a section: `/news` covers `/news/story`, but not `/newsletter`.

Some sites change pages without a full reload. If your hook misses those, use “when the path changes” or “when a page loads or the path changes” for **When**. Scrolling and searching within a page don’t start a hook.

## Change or stop a hook

Open **Hooks** to edit, turn off or delete one. If it says **Paused**, the skill or model has changed since you approved it. Choose **Review and enable** to approve it again.

## If nothing happens

- Check that the hook is **On** and that its site and section match the page.
- For skills, keep the panel open on that tab. Opening the panel on a page that’s already loaded doesn’t start an automatic run, so reload the page.
- Wait for any chat or recording to finish, then reload. Automatic runs don’t interrupt them.
- To see what ran, [check its trace](tracing.md#check-a-skill-hook).

## What gets shared

- **When you choose Review hook:** your request, the site’s address, and the names of your enabled skills with whether each can run automatically. The page’s text isn’t sent.
- **When a skill runs automatically:** the skill’s instructions and the page text it reads.
- **When a shortcut or style appears:** nothing is sent to your AI provider.

Writing your own skill or CSS for a hook? See [Build and test a hook](custom-hooks.md).
