<p align="center">
  <img src="docs/hero.png" alt="TacoDash: live engine diagnostics on your iPhone" width="100%">
</p>

<p align="center">
  <a href="https://mwjack96.github.io/tacodash/?demo"><img alt="Live demo" src="https://img.shields.io/badge/demo-live-5aa9ff?style=for-the-badge"></a>
  <a href="docs/FIELD_TESTS.md"><img alt="Status: field testing" src="https://img.shields.io/badge/status-field%20testing-f5b13d?style=for-the-badge"></a>
  <img alt="Platform" src="https://img.shields.io/badge/iPhone%20%7C%20Android-Web%20Bluetooth-3ecf8e?style=for-the-badge">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-8b96a3?style=for-the-badge"></a>
</p>

<p align="center">
  <b>Turn a $30 Bluetooth OBD2 adapter and your phone into a real time engine monitor, smog pre-check, service tracker and virtual dyno.</b><br>
  One HTML file. No app store, no account, no server. Your data stays on your phone, or in your own Google Drive if you choose.
</p>

---

## Why this exists

My 2014 Tacoma has a spark knock issue covered by a Toyota service bulletin ([T‑SB‑0044‑14](docs/TSB-0044-14.md)). Diagnosing it meant answering questions the dashboard can't: Is the engine actually pulling timing? Under what conditions? Was the software update ever applied? What's the transmission temperature (the truck has no gauge for it)?

Off the shelf scanner apps answer some of that, behind subscriptions, ads and logins. TacoDash answers all of it in one place, keeps the data on your phone, and packages it into a report you can hand to a technician.

## Features

| | |
|---|---|
| **📊 Live dashboard** | Coolant, transmission fluid and torque converter temps, battery voltage, speed, RPM, and driving range (estimated from fuel burned since your last fill up, since the Tacoma doesn't report fuel level over OBD). Tiles turn amber or red when something's off. |
| **🔧 Engine deep dive** | Fuel trims for both banks, ignition timing, airflow, throttle, intake temp, plus estimated horsepower and torque against the factory curve. |
| **💥 Knock watch** | Flags moments when the engine pulls timing below zero under light load, and saves a snapshot of the conditions each time. |
| **🩺 Health and smog** | Stored, pending and permanent trouble codes in plain English, freeze frame data, readiness monitors, and a pass/fail smog pre-check built on California BAR's published OBD rules. |
| **🧬 Software check** | Reads the engine calibration ID and tells you whether Toyota's knock update (T-SB-0044-14) has been applied. |
| **🏁 Virtual dyno** | Do a full throttle pull and get a horsepower and torque curve from vehicle physics, plotted against the factory rating. |
| **⛽ Real MPG** | Calculated from airflow and fuel trims, then calibrated against your actual fill ups. |
| **🗓️ Service tracker** | Mileage based and time based intervals, severe use mode, tire size correction, and one tap logging. |
| **⏺️ Drive recorder** | Logs every reading once per second and exports a CSV plus summary through the iOS share sheet. Send it to Claude (or anyone) for analysis. |
| **☁️ Automatic trip log** | Optional. Every drive records itself when the adapter connects and uploads to **your own** Google Drive through a small Google Apps Script you deploy. Drive keeps a running trip log and service status sheet, and emails you only when something needs attention: a new trouble code, high coolant or trans temp, low voltage, trims out of range, or a service coming due. Trips queue and retry when you're offline. |
| **🧾 Technician report** | One tap bundle: VIN, calibration ID, codes, freeze frame, knock events, dyno result and last drive. |

## Screenshots

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/drive.png" width="200"><br><sub>Drive</sub></td>
    <td align="center"><img src="docs/screenshots/engine.png" width="200"><br><sub>Engine</sub></td>
    <td align="center"><img src="docs/screenshots/health.png" width="200"><br><sub>Health and smog</sub></td>
    <td align="center"><img src="docs/screenshots/service.png" width="200"><br><sub>Service</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/dyno.png" width="200"><br><sub>Virtual dyno</sub></td>
    <td align="center"><img src="docs/screenshots/freeze-frame.png" width="200"><br><sub>Freeze frame</sub></td>
    <td align="center"><img src="docs/screenshots/drive-report.png" width="200"><br><sub>Drive report</sub></td>
    <td align="center"><img src="docs/screenshots/get-started.png" width="200"><br><sub>Get started</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/trip-upload.png" width="200"><br><sub>Trip upload</sub></td>
  </tr>
</table>

## Field testing

TacoDash is now running on the real truck. Every test, what broke, and what got fixed is logged in **[docs/FIELD_TESTS.md](docs/FIELD_TESTS.md)**, with charts and the [raw trip files](samples/).

| Works on the truck | Not yet tested on the truck |
|---|---|
| ✅ iPhone Bluetooth connect (Bluefy + Vgate iCar Pro BLE) | ⏳ Knock detection |
| ✅ VIN and calibration ID | ⏳ Smog pre-check |
| ✅ Live engine data, about 1 sample per second | ⏳ Dyno |
| ✅ Fuel trims, both banks | ⏳ MPG and Range accuracy (needs a fill up) |
| ✅ Trans fluid and torque converter temps (Toyota PID 2182) | ⏳ Freeze frame and technician report |
| ✅ Battery voltage, with a calibration setting (the adapter read about 0.8 V low against a dealer tester) | |
| ✅ Calibration ID: confirmed the knock software update (TSB T‑SB‑0044‑14) **is installed**, and the truck still knocks. [Investigation](docs/FIELD_TESTS.md#key-finding-the-knock-software-update-is-installed-and-the-truck-still-knocks) | |
| ✅ Auto record and Google Drive upload | |

<p align="center"><img src="docs/field-tests/engine-start-voltage.png" alt="Battery voltage through an engine start, from a real test" width="90%"></p>

Watch the repo (Watch → Custom → Releases) to get notified when new versions and test results land.

## Try it

**No hardware needed:** open the [live demo](https://mwjack96.github.io/tacodash/?demo) on any device. It runs on simulated data.

**In your vehicle:**

1. Get a **Bluetooth Low Energy** OBD2 adapter. Tested target: [Vgate iCar Pro BLE 4.0](https://www.amazon.com/dp/B06XGB4873) (about $30). Classic Bluetooth and WiFi adapters won't work.
2. On iPhone, install the free [Bluefy](https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055) browser (Safari doesn't expose Bluetooth to web pages). On Android, use Chrome.
3. Open **[mwjack96.github.io/tacodash](https://mwjack96.github.io/tacodash/)**, plug in the adapter, turn the key, and follow Get Started.

Full walkthrough: [docs/SETUP.md](docs/SETUP.md)

## How it works

```mermaid
flowchart LR
    A[Engine computer] -- CAN bus --> B[OBD2 port]
    B --> C[ELM327 BLE adapter]
    C -- Bluetooth LE --> D[Phone browser<br>Web Bluetooth]
    D --> E[TacoDash<br>single HTML file]
    E --> F[(localStorage<br>on your phone)]
    E -- share sheet --> G[CSV and reports]
    E -. optional .-> H[Your Google Apps Script]
    H --> I[(Your Google Drive<br>trips, trip log,<br>service status)]
    H -. only when needed .-> J[Email alert to you]
```

* **Transport:** Web Bluetooth talks to the adapter's serial characteristic and speaks the ELM327 AT command set.
* **Standard data:** SAE J1979 modes 01 (live data), 02 (freeze frame), 03, 07 and 0A (stored, pending and permanent codes) and 09 (VIN and calibration ID).
* **Toyota data:** transmission temperature uses Toyota enhanced PIDs (mode 21). The app probes the known request codes and keeps whichever one the vehicle answers.
* **Read only by design:** the app never sends commands that change anything on the vehicle. The built in console blocks anything that isn't a read request.
* **No backend:** the whole app is one static `index.html` served by GitHub Pages. There's no TacoDash server.
* **Optional trip upload:** [`apps-script/Code.gs`](apps-script/Code.gs) is a Google Apps Script you deploy under your own Google account. The app posts each finished trip to it with a private key you choose. It saves the raw files, appends a row to `trip_log.csv`, rewrites `service_status.csv`, and emails you only on new problems.

### Estimates and their limits

| Value | Method | Expect |
|---|---|---|
| MPG | Airflow to fuel flow at 14.7:1, corrected by fuel trims and fill ups | Within 5 to 10% before calibration, better after |
| Live horsepower and torque | Calculated load against the factory torque curve | Rough, about 10 to 15% |
| Dyno | Acceleration, mass, rolling resistance and aero drag, smoothed with local regression | A few percent run to run. Validated against a simulated pull (94.5% measured vs 95% true) |
| Smog pre-check | California BAR OBD standards for 2000+ gasoline vehicles | A preview, not an official result |

## Vehicle support

| Vehicle | Status |
|---|---|
| 2012 to 2015 Toyota Tacoma 4.0L V6 (1GR-FE), A750 automatic | 🟡 Primary target, field testing in progress ([log](docs/FIELD_TESTS.md)) |
| 2025 Toyota 4Runner 2.4L turbo | 🔵 Planned (boost gauge, new transmission PIDs) |
| Any OBD2 vehicle (1996+ US) | ⚪ Standard data and codes should work. Toyota specific features won't. |

Tested it on another vehicle? [Open an issue](../../issues) with your results.

## Roadmap

- [x] Live dashboard, trouble codes and smog pre-check
- [x] Service tracker with tire size correction
- [x] Drive recorder and share sheet export
- [x] Knock snapshots, freeze frame and technician report
- [x] Horsepower, torque and virtual dyno
- [x] Automatic trip recording with upload to your own Google Drive and email alerts
- [x] First live connection and drives on the 2014 Tacoma
- [ ] Full field validation (knock, smog, dyno, MPG) on the 2014 Tacoma
- [x] Battery voltage calibration setting (test build)
- [ ] "I hear it" button to tag knock events by ear
- [ ] Native iPhone app (Capacitor): auto connect, background recording, alerts
- [ ] CarPlay Live Activity and widget
- [ ] Vehicle profiles, starting with the 2025 4Runner

## Privacy

Everything you enter (odometer, VIN, service history) and everything the app records stays in your browser's local storage on your phone. There are no accounts, analytics or TacoDash servers. Export and import live on the Setup tab if you want a backup.

Trip upload is **off until you set it up**. When you do, trips go only to the Apps Script you deployed under your own Google account, protected by a key only you know, and land in your own Google Drive. Keep your upload key out of the repo: `Code.gs` ships with the placeholder `CHANGE_ME`.

## Contributing

Issues and pull requests are welcome, especially:

* Adapter compatibility reports (name, model and whether it connected)
* Toyota enhanced PID discoveries for other models
* Logs from the Setup tab console when something doesn't decode right

## Disclaimer

TacoDash is an independent project and is not affiliated with, endorsed by or sponsored by Toyota Motor Corporation. Toyota, Tacoma and 4Runner are trademarks of their respective owners and are used here only to describe compatibility.

Readings are estimates for informational purposes. They're not a substitute for professional diagnosis. Don't operate the app while driving, and only do dyno runs where it's legal and safe.

## License

[MIT](LICENSE) © 2026 Max Jacklen

<p align="center"><sub>Built with <a href="https://claude.ai">Claude</a>.</sub></p>
