# Field tests

Real world testing of TacoDash on the project truck. Each entry records what was tested, what happened, and what changed because of it. Newest entries go at the bottom of each day.

**Test vehicle:** 2014 Toyota Tacoma, 4.0L V6 (1GR‑FE), A750 5 speed automatic, 4x4, about 107,000 miles
**Phone:** iPhone 17 Pro running Bluefy (Web Bluetooth browser)
**Adapter:** Vgate iCar Pro BLE 4.0 (advertises as `IOS-Vlink`, ELM327 v2.3)

Raw trip files from these tests are in [`samples/`](../samples/). No GPS is recorded, and the VIN has been left out.

---

## Summary so far

| Area | Status | Notes |
|---|---|---|
| Bluetooth connect on iPhone | ✅ Working | Fixed in Test 1 and Test 2 |
| VIN, calibration ID | ✅ Working | Read over mode 09 |
| Live engine data (RPM, speed, load, airflow, temps, timing) | ✅ Working | About 1 sample per second |
| Fuel trims, both banks | ✅ Working | Healthy, within ±10% |
| Transmission fluid and torque converter temp | ✅ Working | Toyota enhanced PID `2182` |
| Battery voltage | ✅ Working | Already caught a real charging issue (Test 4) |
| Auto record and Google Drive upload | ✅ Working | Every test below uploaded on its own |
| Fuel level | ❌ Not supported by this truck | Replaced with estimated Range (v0.6.1) |
| Spark knock (TSB T‑SB‑0044‑14) | 🔍 Under investigation | Software update confirmed installed, knock still heard. See below |
| Knock detection | ⏳ Untested | No knock events yet in calm driving |
| Smog pre-check | ⏳ Untested on the truck | Works in demo mode |
| Dyno | ⏳ Untested on the truck | Needs a safe, legal full throttle pull |
| MPG accuracy | ⏳ Pending | Needs a logged fill up to calibrate |
| Freeze frame and technician report | ⏳ Untested on the truck | No trouble codes stored yet |

---

## December 2, 2026

### Test 1: first connection
**Goal:** pair the adapter and read live data.
**Result:** ❌ Failed. iPhone showed `Couldn't connect: undefined`.
**Cause:** Bluefy needs full 128 bit service UUIDs, and the error object it throws has no message, so the app showed `undefined`.
**Fix:** full UUIDs, a fallback service discovery path, readable error messages, step by step logging, and a Copy log button.
**Retest:** ✅ Connected. Found services `18F0`, `180A` and `E7810A71`, used `18F0`, adapter answered as ELM327 v2.3.

### Test 2: device picker
**Goal:** make the adapter easy to find.
**Result:** ⚠️ Worked, but the Bluetooth list showed about 30 unnamed nearby devices.
**Fix:** the picker now filters to known OBD adapter names and services, with a **Show all devices** fallback.
**Retest:** ✅ Only `IOS-Vlink` listed, connected in about 3 seconds.

### Test 3: first drive (9 minutes, 1.3 miles, neighborhood streets)
**Goal:** confirm every live reading and the automatic trip log.

![First drive chart](field-tests/first-drive.png)

| Reading | Result |
|---|---|
| Coolant | 181 to 190 °F, normal |
| Trans fluid / torque converter | 129 to 140 °F / up to 148 °F, normal for a short drive |
| Fuel trims (short + long) | Bank 1 averaged −1.3%, bank 2 averaged +0.5%. Healthy |
| Knock events | 0 |
| MPG (estimated) | About 11.7, typical for short stop and go trips |
| Battery while running | **12.2 to 12.9 V, low.** A charging alternator should hold 13.8 to 14.7 V |

**Takeaways:** every core reading works, including the Toyota specific transmission temps. Auto record and Drive upload worked without touching anything. The battery tile flagged low voltage on the very first drive.

### Test 4: key on, then engine start and idle
**Goal:** check the charging system after Test 3 flagged low voltage.

![Engine start voltage chart](field-tests/engine-start-voltage.png)

| Moment | Reading | Healthy truck |
|---|---|---|
| Key on, engine off | 11.4 V | 12.2 to 12.6 V |
| Right after start | 12.8 V | 13.8 to 14.5 V |
| After 2 minutes idle | 13.0 V | About 14 V |

**Takeaways:** the alternator is producing some charge (voltage rose 1.6 V at start), but it stays well under the normal range, and the battery is deeply discharged. Already checked: battery under a year old, clean terminals, intact 140A ALT and 7.5A ALT‑S fuses, belt replaced April 2025, no battery light on the dash.
**Next:** a free parts store charging system test, with TacoDash running at the same time to check the adapter's voltage reading against a real tester. If the adapter reads low, a voltage calibration setting gets added.

### Key finding: the knock software update is installed, and the truck still knocks
This is the reason TacoDash exists, so it gets its own entry.

Toyota bulletin **T‑SB‑0044‑14** ([summary and official PDF](TSB-0044-14.md)) addresses spark knock on this engine with an ECM software update. The calibration ID read from the truck over mode 09 is **`30480100`**, which matches the bulletin's updated calibration for a 2013 to 2014 4WD automatic and confirms the update **was applied** (most likely around 2018 or 2019). The knock is still there.

**What this rules out**
* The software update was never installed (confirmed installed)
* Spark plugs: replaced at 90,000 miles in April 2025 by a Toyota shop in Dallas, with Denso/OEM plugs

**What's left to investigate**
* Carbon buildup in the combustion chambers or on the valves
* A lean condition under load (fuel trims look healthy at light load so far, see Test 3)
* Hot intake air raising knock tendency
* Fuel quality or octane
* A noise that sounds like knock but isn't detonation (heat shields, exhaust, valvetrain)

**Plan:** record many drives, especially the conditions where the knock happens (light throttle climbs, lugging at low RPM, hot days), and capture a knock snapshot each time: RPM, load, timing, intake temp, coolant temp, and fuel trims on both banks. Then take the technician report to the dealer, showing the update is already installed and the knock happens anyway, with the data on when.

### Finding: no fuel level on this truck
The 2014 Tacoma does not answer the standard fuel level request (`012F`), so the Fuel tile always showed `--`.
**Change (v0.6.1):** the tile is now **Range**. After a full fill up is logged, the app subtracts the fuel burned (from the airflow sensor and fuel trims) from the 21.1 gallon tank and multiplies by real MPG.

---

## Up next
* Charging system test results, and adapter voltage accuracy
* First logged fill up, to check MPG and Range accuracy
* A longer highway drive, for transmission temps under steady load
* Smog pre-check on the truck
* **Knock drives:** record drives in the conditions where the knock happens, and capture snapshots for the dealer
* An "I hear it" button to tag knock by ear, so the data shows exactly when it was heard
