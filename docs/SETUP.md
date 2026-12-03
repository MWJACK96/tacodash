# Setting up TacoDash

About 10 minutes, most of it in the driveway.

## What you need

| Item | Notes |
|---|---|
| Phone | iPhone (with the Bluefy browser) or Android (Chrome) |
| BLE OBD2 adapter | Tested target: **[Vgate iCar Pro BLE 4.0](https://www.amazon.com/dp/B06XGB4873)**. The listing must say BLE or Bluetooth 4.0. Classic Bluetooth and WiFi models won't connect. |
| Vehicle | Any OBD2 vehicle for standard data. Toyota specific features target the 2012 to 2015 Tacoma 4.0L V6. |

## 1. Prepare your phone

1. **iPhone:** install [Bluefy](https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055) from the App Store. **Android:** use Chrome.
2. Open **https://mwjack96.github.io/tacodash/** and bookmark it (Android: Add to Home screen).
3. Have these ready:
   * Odometer reading
   * Stock tire size from the driver's door jamb sticker, and the size you run now
   * When your last oil change and tire rotation were done

> Tried demo mode first? Go to **Setup**, tap **Reset everything**, so sample data doesn't carry over.

## 2. Plug in the adapter

The OBD2 port is under the dash, left of the steering column, around knee height. Push the adapter in until its light comes on.

**Don't pair it in your phone's Bluetooth settings.** BLE adapters connect from inside the app.

## 3. Get Started

Turn the key to ON (or start the engine) and open TacoDash. Get Started walks you through:

1. **Your truck:** prefilled, fix anything that's off. The VIN is read automatically when you connect.
2. **Mileage:** the truck doesn't report its odometer over OBD2, so enter it once and the app counts from there.
3. **Tires:** if you run a different size than stock, the app corrects speed, miles and MPG.
4. **How you use it:** normal, or towing and off road (halves several intervals). Also your tank size for range.
5. **Last services:** oil change and tire rotation. Add the rest later on the Service tab.
6. **Connect:** pick the adapter from the list. It may show as Vgate, IOS-Vlink or iOS-vgate.

## 4. Check the data

| Where | What to look for |
|---|---|
| **Drive** | Real numbers for coolant, battery, speed and RPM |
| **Health** | VIN, engine calibration ID, trouble codes, smog pre-check |
| **Drive, trans fluid tile** | A temperature. If it says *Not available*, copy the log from **Setup** and open an issue. |

## 5. Set up for driving

* **Setup:** turn on **Keep screen on**.
* **iPhone:** Settings, Display & Brightness, Auto Lock: Never (while it's in the car), or keep it charging.
* Optional: **GPS backup** keeps counting miles if the adapter disconnects.

## 6. First recorded drive

1. Tap **Record** at the top.
2. Let the engine fully warm up, idle in park for a minute, hold 2,500 RPM in park for about 30 seconds, then do some steady freeway cruising.
3. Park, tap the timer to stop, then **Share**.

That gives you baseline fuel trims at idle, 2,500 RPM and cruise.

## 7. Optional: automatic trip log in Google Drive

With this on, every drive records itself when the adapter connects and uploads to your own Google Drive. You also get an email when something needs attention.

1. Go to [script.google.com](https://script.google.com), create a project, and paste in [`apps-script/Code.gs`](../apps-script/Code.gs).
2. Change `UPLOAD_KEY` to a private key of your own. **Don't commit your real key.**
3. **Deploy, New deployment, Web app.** Execute as: Me. Who has access: Anyone. Approve the Drive and Gmail permissions.
4. Copy the Web app address (it ends in `/exec`).
5. In TacoDash: **Setup, Trip upload**. Paste the address and your key, then tap **Test upload**.

Your trips land in `My Drive/TacoDash`: raw files in `trips/`, plus a running `trip_log.csv` and `service_status.csv`.

To update the script later, use **Deploy, Manage deployments, edit, New version**. That keeps the same address, so nothing changes in the app.

## Troubleshooting

| Problem | Fix |
|---|---|
| "This browser can't use Bluetooth" | Use Bluefy on iPhone or Chrome on Android. Safari won't work. |
| Adapter doesn't appear in the list | Key to ON, adapter light on, phone within a few feet. Unplug and replug the adapter. |
| Connects but no data | Copy the Setup log and open an issue. Your adapter may use a Bluetooth service ID the app doesn't know yet. |
| Mileage drifts from the dash | Service tab, **Set odometer**. Check your tire sizes in Setup, Edit truck info. |
| Trips not uploading | Setup, Trip upload: check the address ends in `/exec` and the key matches the script. Tap **Send waiting trips**. Trips queue on the phone until they go through. |
| Update not showing | GitHub Pages can take up to 10 minutes. Refresh the page. |
