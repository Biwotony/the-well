# Measuring the launch

## Before enabling the production build

1. Use a dedicated GA4 web stream for ourhonestdays.com. Disable all Enhanced Measurement, automatic user-provided data collection, Google signals, advertising links and other tag destinations. Never add a second tag to the shell. Confirm the reader privacy notice covers Google Analytics and the applicable retention period.
2. Register event-scoped custom dimensions `page_kind` and `creative_code`. Use GA4 session campaign, source, medium and manual ad content for acquisition.
3. Set the public stream ID in `VITE_GA4_MEASUREMENT_ID` at build time and rebuild. The public production ID is in .env.production. Override with an empty value to disable. The tag runs only on the apex hostname after an affirmative footer choice, with Global Privacy Control off. No API secret is needed.
4. Verify with a controlled opt-in after release. Before consent there should be no Google tag requests. After consent, check that Realtime receives one page view per route and the reading events. Check collection payloads for generic page names only. Decline in the footer and verify collection stops and prefixed GA cookies clear. Check Studio separately for zero GA traffic. Disable the ID and rebuild if any checks fail.

## Attribution

Use all four tags together, for example `?utm_source=facebook&utm_medium=organic_social&utm_campaign=ohd_launch&utm_content=s01_a`. Use facebook with organic_social, whatsapp with messaging, and email with email. Creative codes run from s01_a through s04_b, with s01_wa to s04_wa for WhatsApp and s04_pastor for outreach. Only these values are eligible for campaign fields. Attribution is based on the initial landing in this document. It describes the entry creative even when the reader moves on.

## Reading the numbers

- `page_view` uses generic home, stories, story, journey or practice labels. `story_start` signals a loaded story.
- `story_quarter`, `story_half`, `scroll_75` and `story_end_visible` estimate reading depth by scroll position. A jump to the bottom can trigger milestones. `story_engaged` requires 30 focused, visible seconds after scrolling. Mark `read_3min` as a key event after verifying 180 focused seconds in a story. Use `scroll_75` for reaching 75% of the narrative. Neither event verifies comprehension.
- Compare engaged readers per starter and end-visible readers per starter by campaign and creative. Use an ordered session funnel. Check `read_next` for clicks to related stories, `share` for native sharing, and `copy_story_link` and `copy_feed_link` for successful copies. None proves another person opened a link.
- `practice_complete` signals a first completion. `guide_print` and `guide_feedback` measure intent. Do not count them as confirmed leads or sales.

These figures cover consenting readers only. The site supplies synthetic page locations and generic titles, omits referrers and excludes search text, story IDs, form content and private answers. Google runs a third-party script in the page and receives normal network and device information. Keep automatic capture disabled and periodically audit the stream. Analytics cookies are host-only with a 30-day lifetime. The choice is stored locally where possible.
