# SCHOOL-003 — funnel events (draft)

Tracking is OFF with the shipped empty endpoint. With a reviewed collector configured, visitors can opt in; refusal does not block the lesson. Consent and an allowlisted channel are stored for the current browser tab only; changing consent stops future sending. No unique visitor ID, cookies, input text, URL, contact details, IP field or user agent field are sent by the application. Network infrastructure may still receive IP or headers; configure appropriate disclosure, security, access and retention before enabling. Never embed a secret in the public frontend.

Payload: {event, page, source}. Fixed values only. Source: youtube, instagram, tiktok, telegram, direct, other. Use utm_source on campaign links; known source survives the navigation in the same consenting tab. Events are emitted once per event name per document after consent:
- page_view (lesson / landing)
- video_start (first playback event), video_complete (ended event)
- lesson_start (start button or first practice/quiz action)
- lesson_complete (quiz progress transitions to 5/5)
- landing_open (lesson link)
- telegram_click (CTA click, NOT a sent message or confirmed booking)

Suggested reporting: event counts by date and source; click-to-landing-view and completion-to-start ratios only as directional event ratios (not unique-person conversion). Page reloads and repeated visits can increment totals; opt-out, blocked requests and transport failure cause undercounting. No retroactive collection. Genuine bookings must be counted separately. No dashboard/backend yet. Tests intercept the collector and Telegram; never send external traffic or messages. Before release, select a provider, configure the endpoint, verify consent requirements, and test the real collector.
