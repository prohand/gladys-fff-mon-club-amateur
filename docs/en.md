# FFF – mon club amateur

Follow your French amateur football club in Gladys: the next match of every team, the latest results and the standings, read from the website of the French Football Federation (FFF). Inspired by the Home Assistant integration of the same name, modelled on FFHandball.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **FFF – mon club amateur** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

1. On [fff.fr](https://www.fff.fr/3-les-clubs/index.html), search your club and open its page. The **club number** is in the address: `…/competition/club/503959-u-s-hindisheim/…` → `503959`.
2. In the **Configuration** tab of the integration, enter that number (you can also paste the whole address).
3. Optional: the **refresh interval** (30 minutes by default, 10 minutes minimum) and the **match reminder** (24 hours before kick-off by default).
4. Save, then click **Test the club number**: the integration shows the club name, its number of teams and of upcoming matches.

No account is needed: the FFF fixtures and results are public. The integration needs internet access (online service) and only covers French clubs.

## Devices

In the **Discovery** tab, every team of the club entered this season shows up ("HINDISHEIM US – Senior 1", "HINDISHEIM US – U13 2"…). Add the ones you follow. Each team exposes:

| Feature                 | Content                                                                |
| ----------------------- | ---------------------------------------------------------------------- |
| Next match              | text, e.g. `dim. 13/12 15:00 · vs ERSTEIN FC` (`vs` at home, `@` away) |
| Days to next match      | 0 on match day, 1 the day before…                                      |
| Last result             | text, e.g. `3-1 @ ERSTEIN FC` (the team's goals first)                 |
| Goals scored / conceded | in the last match                                                      |
| Rank / points           | in the championship group, when the FFF publishes it                   |

The values are read again at the chosen interval, for every team at once.

## Scenes and dashboards

**Triggers** ("FFF – mon club amateur" card of the scene editor):

- **Match result published**: the final score of a match was published. Filters: team, outcome (win, draw, loss), home or away. Variables: team, opponent, score, goals scored, goals conceded, competition.
- **Match coming up**: once per match, the configured number of hours before kick-off. Filters: team, home or away. Variables: team, opponent, kick-off, pitch, competition, hours left.
- **Match rescheduled**: an upcoming match changes date or time, or is postponed. Filters: team, kind of change. Variables: team, opponent, previous and new kick-off, competition.

On its first start, the integration takes the current season as its starting point: it does not replay old results. It then remembers (in `/data`) what it already announced, even across restarts.

**Actions**:

- **Refresh the club matches**: reads the FFF website right away. Outputs: number of teams, number of upcoming matches.
- **Get the next match of a team**: outputs opponent, home/away, kick-off (ISO date and text), days left, pitch, competition, and "match found".
- **Get the last result of a team**: outputs opponent, score, goals scored and conceded, outcome (`win`, `draw`, `loss`), competition, and "result found".

Example: every Saturday at 9 am, "Get the next match" of the Senior 1 team, then send a message "Match {{opponent}} {{kick-off (text)}} at {{pitch}}".

**"Club matches" widget**: the next matches (with a link to the match page on the FFF website), the latest results in green, grey or red, and a **Refresh** button. Optional setting: one team, to show only that team.

## Limits

- The data comes from the public API of the fff.fr website, which is not documented: the FFF may change it or restrict access. When a request is refused, the connection status of the integration says so, and it retries every 5 minutes while keeping the last data.
- Standings only exist for championships; cups and youth gatherings have none.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-fff-mon-club-amateur/issues).
