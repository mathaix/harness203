# Find local creators with Firecrawl or Tavily

[← Back to the README](../../README.md) · [Connect Firecrawl](../guide.md#connect-firecrawl) · [Connect Tavily](../guide.md#connect-tavily)

A bakery in Laguna Hills wants more weekend visitors. Which food creators reach people who would actually stop in? The owner opens the bakery’s website, connects Firecrawl or Tavily in **Tools** and enters this request in Chat.

> /find-creators Find food creators who cover Laguna Hills and nearby towns. Look for readers asking about pastry prices, opening hours or where to visit.

1. **Identify the audience.** The skill looks for people who can bring customers to the bakery. A creator in a neighboring town might reach regular visitors to Laguna Hills.
2. **Find original posts.** With both connected, the skill can use Tavily to find pastry tastings on social channels and Firecrawl to identify writers behind local café guides. Either service can also handle the search alone. A bakery tagging someone is a lead. Check what that person actually published.
3. **Find similar creators.** If one promising account films pastry tastings with prices, the skill can search for others who use that format. It aims to show five promising leads first and build a shortlist of up to 20 people. Before spending more credits, the skill asks the model to check the saved results for missing details and similar posts. A similar post still needs an author and a market check. Up to four follow-up searches can fill gaps, and Tavily Extract or Firecrawl Scrape can check public pages that still need review.
4. **Check customer interest.** Do readers ask about prices, directions or weekend specials on multiple posts? A creator can cover Laguna Hills without having a local following. If audience location matters, check the top cities in the creator’s Instagram Insights.

For a bakery shipping gift boxes nationwide, change the brief to reviewers comparing gifts. Questions about delivery dates and shipping costs would matter more than directions to the shop.

## Read a creator card

<img src="../images/creator-lead.png" width="336" alt="Sample card for @localbrunch in Laguna Hills, marked Unverified creator with links to the profile and one post.">

**Why is this lead unverified?** In this simulated example, the search found one post by @localbrunch. Select **Post 1** to check the source and **View profile** to review the bio. A single post can make someone worth investigating. The export requires a market, a usable sample and at least two supporting post links.

## Compare creators

Open **Filters** and select Instagram. To look for smaller accounts, set **Maximum** to 10,000 followers. Accounts with missing counts stay out of that range until you clear it. To focus on evidence of visits or purchases, select **Customer interest on 2+ posts**.

Select **Compare** and choose two or three creators. Check these numbers before choosing a partner.

| Measure | How to read it |
| --- | --- |
| Median views | If three videos have 1,000, 3,000 and 45,000 views, the median is 3,000. One viral video can make a small sample look stronger than usual. Compare similar formats and dates. |
| Relevant posts | A sample of 4/10 means four of the ten reviewed posts fit the brief. Open the linked posts to check the match. |
| Customer interest | Six of 28 comments means six visible responses indicated interest. It says nothing about the percentage of followers who would buy. |

A dash means the information was unavailable. Check rounded follower counts on the profile before relying on a strict cutoff. Comparison uses the current shortlist. It makes no new searches and leaves the exported table unchanged.

<details>
<summary>See the filters and a comparison with sample cycling accounts</summary>

<p>These screenshots use simulated results. Only the first creator has a readable comment sample.</p>
<p><img src="../images/creator-filters.png" width="336" alt="Filters for search terms, platform, follower range, public contact and customer interest across multiple posts."></p>
<p><img src="../images/creator-comparison.png" width="336" alt="Comparison of three cycling accounts. The weekend ride guide has 12.5K followers and six of 28 comments showed interest. Missing counts appear as dashes."></p>

</details>

To find more people like a promising creator, open their profile and try this request.

> /find-creators Find other creators who make short pastry tasting videos like this one. Focus on cafés in Laguna Hills and Newport Beach. Check whether viewers ask about prices or weekend pickup.

Searches and page reads count toward the connected services’ credits or daily limits. The skill does not contact creators.

[Run Find creators and review the results](../guide.md#find-creators) · [Explore other integrations](../guide.md#connect-an-app)
