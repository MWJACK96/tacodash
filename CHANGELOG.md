# Changelog

## Unreleased: test build at `/next/` (2026-12-03)
### Changed
* App split into job files (Bluetooth, truck data, diagnostics, calculations, screens, recorder, setup). Same behavior, easier to work on. See `next/README.md`.
### Added
* **I hear knock** button on the Drive tab. Tap it the moment you hear knock. It saves the conditions, then checks timing from 10 seconds before to 5 seconds after and tells you whether the ECU pulled timing.
* **Battery voltage calibration** (Setup tab): match the Battery tile to a real tester once and every reading is corrected. Trip CSVs add a raw adapter voltage column.
* Heard knock events in the knock list, technician report, knock CSV, drive summary, and a new Heard knock column in trip CSVs.

## 0.6.1 (2026-12-02)
### Changed
* Fuel tile is now Range: gallons left are estimated from fuel burned since your last full fill up (the 2014 Tacoma doesn't report fuel level over OBD). Tap the tile to log a fill up.
### Fixed
* iPhone Bluetooth connect: full service UUIDs, fallback discovery, readable errors, Copy log
* Bluetooth picker shows only OBD adapters, with a Show all devices fallback
### Docs
* Field test log with charts from the first real drives (`docs/FIELD_TESTS.md`)
* Sample trip files (`samples/`)
* README field testing section and status

## 0.6.0 (2026-12-01)
### Added
* Auto record: every drive records itself when the adapter connects (trips under a minute are skipped)
* Trip upload to your own Google Drive through a Google Apps Script (`apps-script/Code.gs`), with an offline retry queue
* Script side processing: running trip log, service status sheet, and email alerts only for new problems
### Fixed
* Import data works reliably on iPhone
### Docs
* README, setup guide, screenshots, MIT license

## 0.5.0 (2026-11-30)
### Added
* Estimated live horsepower and torque against the factory 1GR-FE curve
* Virtual dyno: full throttle pull to horsepower and torque curve, compared with the factory rating
* Dyno result included in the technician report

## 0.4.0 (2026-11-30)
### Added
* Knock event snapshots with full operating conditions
* Freeze frame reading (mode 02), saved even after codes are cleared
* One tap technician report: VIN, calibration ID, codes, freeze frame, knock events, last drive

## 0.3.0 (2026-11-30)
### Added
* Drive recorder: one sample per second, condition based fuel trim summary, CSV export through the share sheet

## 0.2.0 (2026-11-30)
### Added
* Get Started onboarding: vehicle profile, odometer, tire size correction, usage, last services
* iPhone layout, WebBLE Safari extension support
* California smog pre-check (MIL, readiness monitors, permanent codes)
* Engine calibration ID check for T-SB-0044-14
* MPG from airflow and trims, calibrated by fill ups, plus driving range

## 0.1.0 (2026-11-30)
### Added
* First release: live dashboard, Toyota transmission temperature, trouble codes, readiness monitors, service tracker, demo mode
