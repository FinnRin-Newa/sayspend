# SaySpend

**Say it. Spend it. See it.**

SaySpend is an AI expense tracker. Instead of filling in forms, you type (or speak) one plain sentence — *"Taxi 38"*, *"Lunch at McDonald's 12.50"*, *"Netflix 15.99"* — and the app's AI turns it into a structured expense: amount, currency, category, merchant and date. The expense lands in your ledger, the charts update, and the AI writes fresh spending insights from your data.

Built for **SLAY HACKS 2026**.

## Live demo

👉 https://finnrin-newa.github.io/sayspend/

No account, no setup. Open the page and start typing expenses.

## What it does

- **One-sentence logging** — type or speak an expense in plain language (English or Chinese, e.g. `打车花了38块`).
- **AI parsing** — the sentence is parsed into amount, currency, category, merchant and date, and the parsed fields are shown for you to check or correct before adding.
- **Dashboard** — monthly total, last-7-days total with week-over-week change, top category, and expense count.
- **Charts** — a category breakdown donut and a 14-day daily spending bar chart, drawn with vanilla canvas (no chart library, no CDN dependency).
- **AI spending insights** — three fresh insights generated from your ledger every time your spending changes (for example: *"You spent 89% more in the last 7 days than the 7 days before"*).
- **Ledger** — every expense listed with category filter and delete. Demo data is seeded so the first visit looks alive; **Clear demo data** wipes it and **Restore demo data** brings it back.
- **Voice input** — the microphone button uses the browser's Web Speech API where supported.
- **Private by design** — your data never leaves the browser. Everything is stored in `localStorage` on your device.

## How the AI parsing works

1. Your sentence is sent to the [Pollinations](https://pollinations.ai/) text API (`GET https://text.pollinations.ai/<prompt>`, no API key needed) with a prompt that asks for **only** a JSON object: `{amount, currency, category, merchant, date}`.
2. The app extracts and validates the JSON, normalizes the category to one of Food, Transport, Shopping, Entertainment, Bills, Health or Other, and shows the result for you to confirm or edit.
3. If the AI service is unreachable or returns unusable output, a built-in offline parser takes over (amount/currency regex + keyword category map) and the UI clearly labels the result as **"Parsed offline"** instead of "AI parsed".
4. Insights are generated the same way: the app sends a compact summary of your ledger (totals by category, week-over-week changes, biggest expense) to the same API and renders the three insights it returns. If that call fails, rule-based insights computed on your device are shown instead.

## How to run

There is no build step and no backend.

```bash
# Option 1: just open the file
open index.html

# Option 2: serve it locally (any static server works)
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Project structure

```
index.html   — page structure
styles.css   — all styling
app.js       — parsing, storage, stats, charts, insights
LICENSE      — MIT
```

## Tech

- Plain HTML, CSS and JavaScript — no frameworks, no build tools.
- Pollinations text API for AI parsing and insights (key-less).
- Vanilla `<canvas>` for charts.
- Web Speech API for voice input (Chrome/Edge).
- `localStorage` for persistence.

## License

MIT — see [LICENSE](LICENSE).
