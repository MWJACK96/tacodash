# Sample trips

Real trip recordings from the project truck (2014 Tacoma, 4.0L V6), exported by TacoDash's auto recorder. One row per second. No GPS is recorded, and the VIN is not included.

| File | What it is |
|---|---|
| [`2026-12-02-first-drive.csv`](2026-12-02-first-drive.csv) | First real drive: 9 minutes of neighborhood streets ([Test 3](../docs/FIELD_TESTS.md#test-3-first-drive-9-minutes-13-miles-neighborhood-streets)) |
| [`2026-12-02-engine-start-idle.csv`](2026-12-02-engine-start-idle.csv) | Key on for 30 seconds, then engine start and 2 minutes of idle ([Test 4](../docs/FIELD_TESTS.md#test-4-key-on-then-engine-start-and-idle)) |

## Columns

`Time, Seconds, Odometer mi, Speed mph, RPM, Load %, Throttle %, Airflow g/s, Coolant F, Intake air F, Trans fluid F, Torque conv F, Timing deg, STFT B1 %, LTFT B1 %, STFT B2 %, LTFT B2 %, Battery V, Fuel level %, Instant MPG, Fuel gal/hr, Knock events`

Blank cells mean the truck didn't answer that request at that moment. `Fuel level %` is always blank because this truck doesn't report it. `Trans fluid F` and `Torque conv F` come from the Toyota enhanced PID `2182`.

Open them in any spreadsheet, or with pandas:

```python
import pandas as pd
trip = pd.read_csv("2026-12-02-first-drive.csv")
trip.plot(x="Seconds", y=["Speed mph", "Battery V"], subplots=True)
```
