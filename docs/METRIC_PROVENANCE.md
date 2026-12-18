# ScrollBack — Metric Provenance & Accuracy Register

All statistics are computed locally from the user's selected Instagram JSON export for the chosen reporting year (`tz` = browser IANA timezone). ScrollBack never claims access to Instagram screen time, watch duration, or unrecorded activity.

| Card / Metric | Primary Export Sources | Calculation & Eligibility | Accuracy & Limitations |
| :--- | :--- | :--- | :--- |
| **Likes & Reels Liked** | `liked_posts.json` | Exact count of entries in selected year; reels identified by `/reel/` URL. | **Exact** for export records (`needs >= 10`). |
| **Peak Hour & Clock** | `liked_posts`, `saved_posts`, `stories`, `posts`, optional `messages` | 24-hour local-clock histogram of recorded event timestamps (`needs >= 100`). | **Exact** for recorded timestamps; not screen-time duration. |
| **Loudest Month & Timeline** | Same event sources + `busiestDay` | Monthly event totals + single busiest calendar day (`>= 3` active months). | **Exact** for recorded events in selected year. |
| **Top Creators & Hashtags** | `liked_posts.json`, `post_comments*.json` | Aggregated owner handles and `#hashtags` (`>= 2` creators / `>= 3` tags). | **Exact**. |
| **Saved Posts & Audio** | `saved_posts.json`, `saved_music.json` | Exact counts of saved items and tracks in selected year. | **Exact**. |
| **Searches** | `word_or_phrase_searches.json`, `keyword_searches.json` | Unique queries & total searches (`>= 5`); hidden under Safe to Share. | **Exact**. |
| **Stories & Posts** | `media/stories.json`, `media/posts*.json` | Monthly story counts, post counts, captions, and up to 18 sampled story frames. | **Exact** counts; media thumbnails depend on ZIP media inclusion. |
| **New Faces & Unfollows** | `followers_*.json`, `following.json`, `recently_unfollowed_*.json` | Accounts *you* followed/gained/unfollowed in year. | **Exact**; explicitly notes Instagram never lists who unfollowed you. |
| **Inbox / Top Partner / Midnight Person** *(Full)* | `messages/inbox/*/message_*.json` | Direct vs group message counts; `midnightPerson` = 1:1 threads `00:00–03:59` (`>= 10` msgs). | **Exact**; omitted in `Content Only`. |
| **Streak / Quiet / Unexpected / Comeback** *(Full)* | `messages/inbox/*/message_*.json` | Consecutive calendar days (`>= 5`), early-vs-late drop (`wentQuiet`), surge (`unexpected`), `>= 30d` gap (`comeback`). | **Exact** on exported threads; conservative thresholds avoid claiming intent. |
| **Reels Shared** *(Full)* | `messages` (`share.link` `/reel/`) | Sent vs received reel links across all eligible threads. | **Exact** for shared reel links. |
| **Language & Top Words (`myWords`)** | Sent messages (`mine`) | Exact word frequency via `Counter` (stopword/URL/name filtered). | **Exact** (`myWords` pruning removed in Phase 06 verification). |
| **Vocab Evolution (`vocabEvo`)** | Sent messages (`qWords[0..3]`) | Quarterly cleaned word frequency (`>= 2` active quarters). | **Exact below 4,000 unique words/quarter**; above `4,000`, `vwMap` prunes singletons (`wv <= 1`) to bound heap. |
| **Emoji Evolution** | Sent messages (`emojiIn` grapheme segments) | Quarterly top emoji counts preserving ZWJ & skin-tone sequences. | **Exact**. |
| **Texting Age** *(Full)* | `textstyle.js` (`myStyle`) | Heuristic estimate from reply cadence, punctuation, slang, and message length. | **Heuristic estimate** (clearly labeled not actual age). |
| **Archetype, Awards & Letter** | Derived summary `D` | Deterministic rule-based scoring (`persona.js`, `awards.js`, `letter.js`). | **Deterministic local rules**; zero AI; letter omits all personal names/quotes. |
