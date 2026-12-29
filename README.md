# Risk Radar

What Indian companies pay for commodities, and which hedges have worked. https://s-ganti.github.io/risk-radar/

75 companies, 66 inputs, public data only, rebuilt every evening by one script.

## What it answers

1. How much more does each company pay now than in FY26, in rupees crore?
2. What could a bad year cost on top of that?
3. For each input, which futures contract is the best hedge, and how much of the price variance did it remove in months the test had not seen?
4. What should the company do about each input?

## The pages

| Page | What it is for |
|---|---|
| Overview | Every rupee from sector to input to hedge, with a slider that replays prices since April 2025 |
| Companies | One company: what it buys, 100 possible years, and sliders for hedging and passing on cost. Input shares can be edited, or enter your own company |
| Inputs | All 66 inputs as a map, sized by spend and coloured by how well they can be hedged |
| Stress | Replay a past shock, drag across the chart to pick any period, or set your own moves |
| Hedge desk | What a contract would have done to the price paid, and how many lots a year needs |
| My board | Tiles you add, move, resize and edit, then print or share as a link |
| Method | How each number is made, how often it has been wrong, and what is left out |

Boards and your own figures are saved in your browser only. A share link carries the board inside the link itself, so send it only to people who should see it.

## How it works

Each input has two rupee prices, and the gap between them is the point.

| Price | Source |
|---|---|
| What India paid | Wholesale Price Index, 2022-23 base, chained to the 2011-12 series |
| What a hedge settles on | World futures (Yahoo Finance) or IMF monthly averages (FRED), converted to rupees |

- **A year of buying.** 4,000 possible years, drawn as three-month blocks from nine years of real monthly moves, all markets together. The range is widened by a rule learned from its own past misses and checked on later months. See `engine/budget.py`.
- **Hedge scores.** Ratio fitted on the first 60% of months, scored on the rest, over six-month moves. A contract is only considered if it is the same commodity, a feedstock or a close substitute; the link is written down in `data/contracts.json`.
- **Share-price test.** Do a company's shares fall when its own input basket gets dearer? Newey-West errors, false discovery rate held to 10%.
- **Daily risk.** Volatility-weighted historical simulation, with Kupiec tests shown on the Method page, including the ones that fail.

A company gets a rupee figure only if at least half of what it buys and sells has a usable price. Twelve do not, and the page says why.

## What is measured, estimated and judged

Measured: prices, hedge scores, share-price reactions. Estimated: the share of cost each input makes up, read from annual reports and checked against filings where a company discloses it. Judged: whether a company absorbs a price rise or passes it on.

MCX publishes no free price history, so MCX contracts are scored on the world futures they follow.

## Layout

```
index.html                 the site, one self-contained file. Built: do not edit
site/src/                  the source of the site, one file per page; stream.js draws the moving lines
scripts/build_site.py      joins site/src into index.html
scripts/build_model.py     fetches everything and writes data/model.json
data/universe.json         companies and their input shares
data/contracts.json        contracts, lot sizes, candidates and economic links
data/calendar.json         dated events shown on the overview
data/commodities.json      reference sheet. Built by scripts/build_commodities.py: edit that, not this
data/corrections.json      errors found in earlier versions, with sources
engine/                    risk maths, standard library only
scripts/pipeline.py, compute_risk.py    data for the MCP servers
mcp_servers/               three MCP servers over the same data
```

## Run it

```bash
python scripts/build_model.py                 # live fetch, about 20 seconds
python scripts/build_site.py
python -m http.server 8652                    # then open http://localhost:8652
node --test tests/*.test.js
python -m unittest discover -s tests -p "test_*.py"
python tests/test_engine.py
python tests/test_mcp_servers.py
python scripts/validate.py
```

Edit `site/src/`, never `index.html`, then run `build_site.py`. `tests/page.test.js` fails if the two disagree. It also checks the page's own sums against the nightly job, draws every chart at three widths, and checks that a shared link cannot bring in anything the page does not know.

If a source fails, `build_model.py` stops and the last good model stays published with its date. The Indian index is also saved in `data/wpi_2023.json`, in case the government site refuses the server.

## MCP servers

```bash
pip install mcp        # SDK 1.x and 2.x both supported
```

Registered in `.mcp.json`; all three speak stdio.

- **`risk-engine`** — `run_var`, `backtest_var`, `fit_garch`, `fit_tail`, `joint_stress`, `hedge_effectiveness`, `basis_risk`, `company_cfar` (reads `data/model.json`), `model_summary`
- **`india-markets`** — `get_spot`, `get_series`, `get_volatility`, `get_correlations`, `get_regime`, `hedgeability`, `score_history`
- **`regwatch`** — `diff_watchlist`, `check_elapsed_deadlines`, `fetch_notifications`, `search_official`, `list_sources`

The point of the MCP layer is not convenience. It is that the weekly cycle agent
must **compute** its figures rather than assert them, and `regwatch` exists
because of a specific failure: the RBI moved the FCNR(B) window forward by a
month in August 2026 and the dashboard counted down to the old date for three
weeks. Prices refreshed nightly the whole time. A stale price is an annoyance; a
stale *rule* is a wrong answer delivered with confidence.

## Commodity reference sheet

Structure follows the [Commodities 101](https://commodities101.morgandowney.com/) fact-sheet breakdown — family, symbol, how-it-trades (venue, benchmark, lot, price terms, settlement, curve, liquidity), producers / consumers / importers, main uses, price drivers, key stats — with the India hedgeability layer added.

Supply concentration is **computed** from producer shares via a Herfindahl band rather than hand-set, with documented overrides where world shares misstate India's sourcing (Australia is 52% of seaborne coking coal but ~85% of India's imports; China is 44% of copper *refining* where mine shares are fragmented).

48 of the 97 markets carry full profiles; the rest carry structural facts and trading terms only.

## What was deliberately removed

A risk tool cannot survive being caught generating its own evidence. These were cut rather than caveated:

- **Counterparty risk table** — invented counterparties whose fabricated limit utilisations were being pushed into the real cockpit escalation queue
- **Backtest on synthetic outcomes** — the mock was constructed so the ensemble won, and the tool cited that as evidence for multi-model weighting. Replaced with tests on real price history, shown on the Method page
- **Structured-judgment model family** — claimed a seeded AHP pairwise matrix and a Delphi panel that did not exist, while drawing its ratings from the same inputs as the objective model. Carried 15% of ensemble weight and added no independent information
- **GPD/EVT fitted to Monte-Carlo output** — circular; fitting an extreme-value distribution to the simulator's own draws recovers the simulator's assumptions, not the market's tails
- **Alpha Vantage key entry** — asked the viewer to paste a personal API key into the browser to repair the correlation matrix the pipeline now computes
- **"Probability of breach"** on a logistic whose coefficients were never fitted to outcomes

## Limits

- Stress periods you pick yourself use weekly prices, so a spike of a few days can be missed. The named ones use daily prices.
- Yahoo Finance data may not be resold. Selling this needs licensed exchange data first.
- Front-month futures joined together add some false movement.
- Not modelled: duty changes, freight, hedges a company already holds, stock on hand.
- This is analysis, not advice to trade.
