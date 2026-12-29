<picture>
  <source media="(prefers-color-scheme: dark)" srcset="immagini/copertina-scura.png">
  <img src="immagini/copertina-chiara.png" alt="The €38,000 quote really costs €46,000: €1,900 shipping, €1,600 tooling and €4,500 in rush costs caused by late deliveries">
</picture>

<p align="center">
  Drop in your supplier quotes and see what they really cost, with the source of every number.<br>
  Then find out where time gets stuck in a process. Free, open source, no keys to set up.
</p>

<p align="center"><a href="https://analisi-preventivi.netlify.app"><b>Try it online</b></a> · <a href="README.md"><b>Italiano</b></a></p>

![Three quotes dropped on the page: the real cost of each one, a traffic light and the source one click away](immagini/analisi.gif)

The app and its sample documents are in Italian.

## The lowest quote costs €4,800 more

Concessionario Aurelia, a made-up car dealer, buys 1,000 wallbox brackets and gets three quotes.

| | Supplier A | Supplier B | Supplier C |
|---|---:|---:|---:|
| **Quoted price** | **€38,000** | €41,200 | €42,500 |
| Shipping | €1,900 | included | included |
| Tooling | €1,600 | included | included |
| Average rush costs per order | €4,500 | €0 | €0 |
| **Real cost** | €46,000 | **€41,200** | €42,500 |
| Late orders | 3 of 4 | 0 of 3 | 0 of 2 |
| | 🔴 Red | 🟢 Green | 🟡 Yellow |

Those extra €8,000 appear nowhere in Supplier A's quote.
Shipping and tooling are in the general terms of sale, rush costs are in the delivery history.

## Where time gets stuck

![The calculator: three switches take a case from 26 hours 30 to 3 hours 30](immagini/calcolatore.gif)

The calculator has its own page: <https://analisi-preventivi.netlify.app/calcolatore>.
It splits a process into work and waiting. You enter times in office hours, and a day is 8 hours.
In the example a purchase takes 26.5 office hours, and for 24 of them nobody is working on it.

## Run it on your computer

You only need [Node.js](https://nodejs.org) 20 or later. There is nothing to install.

```bash
git clone https://github.com/Martes-AI/analisi-preventivi.git
cd analisi-preventivi
node strumenti/server.mjs
```

Open <http://localhost:8787> and drop in the three quotes from `public/documenti`.

**Giving a demo?** Start it with `DA_ZERO=si node strumenti/server.mjs` ("from zero"). It opens empty every time, with no sample data and nothing saved, so you load the spreadsheet and the quotes yourself. To make that the default on your computer, run `touch .da-zero` in the app folder.

## Chat with the agent

Next to the cards there is an agent. Type «Occupatene tu» ("take care of it") and it reads the quotes, opens the supplier terms, delivery history, courier rates and purchasing rules, asks the engine for the real cost, and drafts the order email for a person to approve.

![The agent opens the documents, runs the numbers and drafts the order for Supplier B. A person approves it, then a what-if question updates the cards](immagini/chat.gif)

The replies are real and take as long as shown here. The wording changes a little each time, the numbers do not.

**The chat only runs on your own computer, with your own Claude.** You need [Claude Code](https://code.claude.com/docs/en/setup) and a paid plan:

```bash
claude auth login            # you sign in with Claude, not with this app
node strumenti/server.mjs    # then open http://localhost:8787
```

Online, the page shows these same steps instead of the chat.

**Nobody can use someone else's Claude.** Claude Code keeps the login on your computer and the app never reads it. The chat code is not deployed and Netlify holds no credentials. Your copy only answers to your own computer, so a colleague on the same Wi-Fi cannot open it. Anyone who downloads the app has to sign in with their own account.

**API keys are not used.** The app relies on your Claude Code login and ignores `ANTHROPIC_API_KEY`, so you never pay per use by accident. To change that in your own copy, add the variable to the `tenute` list in [`strumenti/agente/claude.mjs`](strumenti/agente/claude.mjs). We have not tested that route. Keep the key in an environment variable, never in the code.

The agent has four tools and no others: it cannot see your files, go online or send email. An order to a red supplier is blocked in code.
When you use the chat, the data read from your quotes and spreadsheet goes to Claude under your account.

## Connect it to Claude or Codex

There are two ways to use the app with Claude. Both use your own account.

- **From Claude, over MCP.** You stay in Claude's chat. Claude sends the figures to the app, gets the results with their sources, and answers you. It always uses the default rules, and the figures go through the app's server, which does not store them.
- **From the app, on localhost.** The [chat next to the cards](#chat-with-the-agent) uses Claude Code on your computer. It is not on the public site because visitors would be spending the publisher's subscription, and [Anthropic forbids that](https://code.claude.com/docs/en/legal-and-compliance).

For the first one, the app is an MCP server with three read-only tools.

```bash
claude mcp add --transport http analisi-preventivi https://analisi-preventivi.netlify.app/mcp
codex mcp add analisi_preventivi --url https://analisi-preventivi.netlify.app/mcp
```

Then ask:

> Use the Analisi Preventivi MCP server. Compare the three quotes for Concessionario Aurelia, give me the real cost of each one with the source of every number, and write the confirmation email to the right supplier.

You use your own Claude, on your own plan. The app never sees your credentials.

## How it works

- **PDFs and spreadsheets never leave the browser.** The page reads them on your computer.
- **No number comes from an AI model.** Tested code does the maths, in whole cents.
- **One engine.** The page and the server run the same `motore.wasm`, compiled from Rust.

```
real cost = price + shipping + tooling + average rush costs per order
```

A supplier is red when more than 20% of its orders arrive over 5 days late.
Green is the lowest real cost among the others.

Press **Regole usate** to change these rules. They are saved in your browser, and both the cards and the agent use them.

![The approval threshold drops from €50,000 to €40,000, so the €41,200 order now needs management approval](immagini/regole.gif)

Press **Carica i tuoi dati** ("load your data") to replace the sample company data with your own Excel file. It has three sheets: suppliers, past deliveries and courier rates. Start from [the sample file](public/documenti/Dati_Concessionario_Aurelia.xlsx). From Google Sheets, download the sheet as `.xlsx`. The data stays in your browser, and an unreadable cell is reported with its sheet and row.

![Loading an Excel file updates the cards: without late deliveries Supplier A drops from €46,000 to €41,500 and from red to amber](immagini/dati.gif)

In this test file Supplier A always delivers on time: its real cost falls from €46,000 to €41,500, and Supplier B still wins by €300.

It only reads quotes in the format of the three samples. For any other PDF it opens a form and leaves uncertain fields empty.

## Why Rust

These numbers decide who gets a €40,000 order, so we picked the language for the mistakes it prevents.

- **Same numbers everywhere.** Rust compiles to one WebAssembly file, `motore.wasm`, that runs in the browser and on the server. The maths is written and tested once.
- **No way out for your quotes.** The engine has no access to the network, files or clock. It takes data in and gives a result back, and an automated test checks this.
- **Exact amounts.** Money is stored as whole cents (`i64`), with no floating-point rounding.
- **Mistakes show up early.** Add a new traffic-light colour, forget to handle it, and the program won't compile.
- **Small download.** The maths, the PDF and Excel readers and the MCP server fit in about 400 KB compressed.

Don't expect a visible speed gain on three quotes: when you use Claude, the model's answer takes most of the time.

## Put your own copy online

[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/Martes-AI/analisi-preventivi)

It fits Netlify's free plan, with no variables to set and nothing to compile.
On new accounts the site starts private: press **Make public** on the project page to share it.

## Development

```bash
npm install && npx playwright install chromium
npm test
```

After a change in `crates/` or `dati/`, rebuild the engine with `bash strumenti/costruisci-wasm.sh`. It needs Rust and the `wasm32-unknown-unknown` target.

Made by [Martes AI](https://www.martes-ai.com). Code under the [MIT](LICENSE) licence, Inter and Newsreader under the [SIL Open Font](public/fonts) licence.
