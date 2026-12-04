# Every game: the research behind Phase 10A

Gathered 2026-12-04 from public sources. Each line names its source. Where a point could not be
checked, it says so. This is background for the build, not legal advice: Legal question 5 asks
the attorney.

## 1. What a South African bookmaker may offer online

- **Sport and horse racing** are lawful online for a provincially licensed bookmaker.
- **Casino-style games on bookmaker sites are contested.**
  - The National Gambling Act (s11) bars an "interactive game" unless national law allows it.
    On 27 February 2026 the NGB told the provincial boards to stop approving remote game servers
    (RGS), which run slots, live casino, crash and instant games, and to act against them. The
    NRCS will no longer certify RGS under SANS 1718. Operators must use a certified wagering and
    record-keeping system (SANS 1718-4).
    https://www.ngb.org.za/wp-content/uploads/2026/02/Media-Release_RGS.pdf ·
    https://www.ngb.org.za/wp-content/uploads/2026/03/NOTICE-TO-PLAS-RGS.pdf
  - *Portapa (Supabets) v Casino Association*, [2025] ZASCA 158 (October 2025): a bookmaker may
    not take fixed-odds bets on casino games such as roulette, live-streamed included, under the
    Gauteng Act. A casino game is not an "event or contingency".
    https://businesstech.co.za/news/government/841354/court-ruling-brings-big-changes-for-gambling-in-south-africa/ ·
    https://www.eversheds-sutherland.com/en/global/insights/game-over-south-africa-reasserts-its-ban-on-online-gambling
  - The NGB reads the ruling as national. Large operators say it binds Gauteng only and that their
    games are approved by provincial boards; the Western Cape and Mpumalanga are reported as more
    flexible. In June 2026 one large operator still called itself "SA's biggest online casino".
    https://mybroadband.co.za/news/internet/616361-hollywoodbets-and-betway-go-full-wolf-of-wall-street.html ·
    https://mybroadband.co.za/news/internet/656177-hollywoodbets-finally-says-the-quiet-part-out-loud.html ·
    https://allafrica.com/stories/202611200230.html
  - Reported deadline of 30 June 2026 to remove RGS games: secondary sources only, not checked.
- **Lucky numbers:** the Mpumalanga High Court found bets on SA National Lottery results unlawful
  under the Lotteries Act in 2021 (https://www.saflii.org/za/cases/ZAMPMBHC/2021/39.html). No final
  ruling on the merits was found. Bets on foreign or bookmaker-run draws rest on provincial
  approval.
- **Virtual sports:** no source addresses them directly. Not checked.
- **Poker:** peer-to-peer play is an interactive game. No SA bookmaker was found offering it.
  Out of scope.
- **Bills:** the Remote Gambling Bill (B11-2024) is unlikely to pass before 2027
  (https://www.dailymaverick.co.za/article/2026-11-15-south-africa-cant-win-a-bet-against-online-gambling/).
  A new National Gambling Amendment Bill is being prepared (https://pmg.org.za/committee-question/38668/).
- **Size:** the NGB reports bookmaker revenue as "sport" without splitting casino-style games out
  (FY2024/25: R47.9bn, 86% of betting revenue online).
  https://www.ngb.org.za/wp-content/uploads/2026/04/Summary-Gambling-Sector-Performance-FY2024-25.pdf

## 2. Signs of harm that differ by game

- **Slots and fast casino games carry the most risk.** GambleAware's *Patterns of Play* (2022,
  139 000 accounts): online gaming, slots above all, carried higher risk than betting, and players
  who mix betting and casino were the most at risk.
  https://natcen.ac.uk/sites/default/files/2022-12/Patterns-of-Play_Summary-Report_final.pdf
- **Speed matters.** In a study of 43 731 online gamblers, how often events come round was the
  strongest driver of how much was played in a session.
  https://link.springer.com/article/10.1007/s10899-022-10115-9
- **Casino and sport need different measures.** Ukhov, Bjurgert, Auer and Griffiths (2021):
  deposit volume and session length mattered most for casino players. (Read through citing
  papers, not the original.)
- **What regulators watch** (UK Gambling Commission customer interaction guidance, 2022, updated
  2023): night play, session length, deposits rising, cancelled withdrawals, failed deposits,
  several payment methods, chasing losses, erratic stakes, and play across products.
  https://www.gamblingcommission.gov.uk/manual/customer-interaction-guidance-for-remote-gambling-licensees-formal-guidance/requirement-5-customer-interaction-guidance-for-remote-gambling-licensees-sr
- **How games are made safer in the UK:** since October 2021 no autoplay, no spin under 2.5
  seconds, no turbo, no celebrating a "win" at or below the stake, net position and time shown.
  Since January 2025 a 5 second minimum for other casino games. A slot stake cap of £5 (£2 for
  ages 18 to 24) since 2025.
  https://www.gamblingcommission.gov.uk/consultation-response/online-games-design-and-reverse-withdrawals/ogdrw-annex-1-summary-of-changes-to-rts ·
  https://www.gamblingcommission.gov.uk/news/article/new-rules-boosting-safety-and-consumer-choice
- **Sport:** frequent play, varied and rising stakes early on (Braverman and Shaffer, 2012,
  https://pmc.ncbi.nlm.nih.gov/articles/PMC3324590).
- **Crash games:** no peer-reviewed study found. Treated like fast casino games.
- **Lottery-style:** weekly draws are low risk; draws every few minutes carry more, on thin
  evidence (https://pmc.ncbi.nlm.nih.gov/articles/PMC8326295/).

## 3. What operators can export

- Casino wallet feeds carry, per round: game id, round id, session id, stake, win, bonus and real
  money apart, free-round id. **Not** the game's category or RTP: those are in the game catalogue.
  Example of a public spec: https://groove-docs.pages.dev/transaction-api/index.print
- Regulators who collect play data keep casino play as **sessions** (start, end, stake, win), not
  every spin: Denmark's SAFE standard records, v2.1, 2025.
- SA platform vendors share export specs under NDA only. Phase 13 maps a real one.

So Londa asks for a game list and a sessions file (Appendix A), and keeps bets for sport,
racing and numbers.

## 4. Promotions

- The Act (s15) bars advertising that presents gambling as "free" or "discounted" as an
  inducement, or that encourages leaving the exclusion register. The NGB asked the boards to
  review influencer promotions (1 December 2025).
  https://www.ngb.org.za/wp-content/uploads/2025/12/NGB-Statement-Gambling-Advertising.pdf
- Free spins are an inducement of exactly that kind, and the games themselves are contested.
- In the UK since January 2026, wagering is capped at 10 times and offers mixing products (bet,
  then get casino spins) are banned.
  https://www.gamblingcommission.gov.uk/news/article/gambling-promotions-to-be-safer-and-simpler

**What Londa does with this (owner's decision, 2026-12-04):** protection covers every game;
promotion never covers a casino game, virtual sports wait for the attorney, and no draft offers
free spins.
