# TacoDash, split by job (test build)

This folder is the same app as the main `index.html`, reorganized so each file does one job. It's live as a test build at **https://mwjack96.github.io/tacodash/next/** until it's proven on the truck, then it replaces the main version.

## How the files fit together

`index.html` is the shell. It holds the page layout and loads the other files in order:

| File | Job |
|---|---|
| `css/styles.css` | Colors, fonts, tile sizes, layout |
| `js/core.js` | Settings, saved data on the phone, tire math, the live data store, the log |
| `js/bluetooth.js` | Finds the adapter, connects, sends commands and reads replies |
| `js/pids.js` | Turns raw replies like `41 05 7B` into numbers like 181 °F, including Toyota transmission temps |
| `js/diagnostics.js` | Trouble codes, readiness, freeze frame, knock events and the I hear knock button, technician report, smog check |
| `js/calculations.js` | Horsepower, dyno, fuel economy, mileage |
| `js/demo.js` | Fake truck data for demo mode |
| `js/screens.js` | Draws the tiles and lists on every tab |
| `js/app.js` | The conductor: connect, the polling loop, buttons, settings |
| `js/recorder.js` | Records drives, builds CSVs and summaries, uploads trips to Google Drive |
| `js/wizard.js` | The Get Started screens |
| `js/main.js` | Starts everything once all files have loaded |

One reading, start to finish: `bluetooth.js` asks the truck for coolant temp, `pids.js` decodes the reply, `calculations.js` uses it where needed, `screens.js` shows it in the tile, and `recorder.js` writes it to the trip log.

## Checked before publishing

The split version was run side by side with the main version against a simulated truck. Every tab, the technician report and all live readings matched, with no errors. The only differences are the new I hear knock button and the labels it adds.
