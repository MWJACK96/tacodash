"use strict";
/* =====================================================================
   TacoDash core: settings, saved state, vehicle helpers, live data, log
   Loaded first. Everything else builds on the values defined here.
   ===================================================================== */

/* =====================================================================
   TacoDash web: 2014 Tacoma 4.0L V6 (1GR-FE), A750F 5 speed automatic
   Talks to a Bluetooth Low Energy ELM327 style OBD adapter.
   Read only: the app never sends commands that change the truck.
   ===================================================================== */

// ---------- Settings ----------
const LIMITS = {
  coolantWarn: 215, coolantBad: 225,
  transWarn: 220, transBad: 245,
  voltsLowRun: 13.0, voltsLowOff: 12.2, voltsHigh: 15.0,
  trimWarn: 10, trimBad: 20,
};
const DEFAULT_SERVICES = [
  {key:"oil",     name:"Oil + filter",          miles:5000,   months:6},
  {key:"rotate",  name:"Tire rotation",         miles:5000,   months:null},
  {key:"grease",  name:"Grease driveshaft",     miles:5000,   months:null},
  {key:"cabin",   name:"Cabin air filter",      miles:15000,  months:12},
  {key:"airfilt", name:"Engine air filter",     miles:30000,  months:36},
  {key:"brakefl", name:"Brake fluid",           miles:30000,  months:24},
  {key:"diffs",   name:"Diffs + transfer case", miles:30000,  months:null},
  {key:"atf",     name:"Trans fluid (ATF WS)",  miles:60000,  months:null},
  {key:"coolant", name:"Coolant",               miles:100000, months:120},
  {key:"plugs",   name:"Spark plugs",           miles:120000, months:null},
];
// Common BLE service UUIDs used by OBD adapters (OBDLink CX, Vgate, Veepeak, generic clones)
const u16 = n => "0000"+n.toString(16).padStart(4,"0")+"-0000-1000-8000-00805f9b34fb";
const errText = e => !e ? "unknown error" : typeof e === "string" ? e : (e.message || e.name || (()=>{ try{ return JSON.stringify(e); }catch(_){ return String(e); } })() || String(e));
const BLE_SERVICES_RAW = [
  0xfff0, 0xffe0, 0x18f0, 0xae00, 0xbeef,
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
  "0000fff0-0000-1000-8000-00805f9b34fb",
];
const BLE_SERVICES = [...new Set(BLE_SERVICES_RAW.map(x => typeof x === "number" ? u16(x) : x.toLowerCase()))];
// Toyota specific transmission temperature candidates (community documented, 2nd gen Tacoma A750)
// f(bytes) returns °F. Byte index 0 = first data byte after "61 xx".
const TT = v => ((v * 7 / 100) - 400) / 10;
const TRANS_CANDIDATES = [
  {cmd:"2182", pan:[0,1], conv:[2,3]},
  {cmd:"21D9", pan:[4,5], conv:[6,7]},
];

// ---------- Storage ----------
const store = {
  get(k, d){ try{ const v = localStorage.getItem("tacodash."+k); return v==null ? d : JSON.parse(v);}catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem("tacodash."+k, JSON.stringify(v)); }catch(e){} },
};
let S = store.get("state", null) || {
  odo: 0, odoSetAt: null, lastDist: null, gps: false, theme: "night",
  services: DEFAULT_SERVICES.map(s => ({...s, lastMiles:null, lastDate:null})),
  transProfile: null,
};
S.vehicle = Object.assign({setup:false, name:"", year:"2014", model:"Toyota Tacoma", engine:"4.0L V6 (1GR-FE)",
  trans:"5 speed automatic", drive:"4x4", vin:"", vinRead:"", stockTire:"265/70R16", tire:"265/70R16", use:"normal", tank:21.1, weight:4450}, S.vehicle||{});
S.dyno = S.dyno || [];
S.knockLog = S.knockLog || [];
S.freeze = S.freeze || null;
// Battery voltage calibration: added to the adapter's reading (the adapter measures at the OBD port, which can read low)
S.voltsCal = Object.assign({offset:0, at:null, how:""}, S.voltsCal||{});
S.fuel = Object.assign({tripGal:0, tripMi:0, lifeGal:0, lifeMi:0, fillGal:0, fillMi:0, fillOdo:null, cal:1, fills:[]}, S.fuel||{});
function save(){ store.set("state", S); }

// ---------- Vehicle helpers ----------
function tireDia(str){
  if(!str) return null;
  const t = str.toUpperCase().replace(/\s/g,"");
  let m = t.match(/(\d{3})\/(\d{2})[A-Z]*R?(\d{2})/);             // 265/70R16
  if(m) return 2*(+m[1])*(+m[2])/100/25.4 + (+m[3]);
  m = t.match(/^(\d{2}(\.\d+)?)X\d+(\.\d+)?[A-Z]*R?(\d{2})/);    // 33x12.50R17
  if(m) return +m[1];
  return null;
}
function tireFactor(){
  const a = tireDia(S.vehicle.stockTire), b = tireDia(S.vehicle.tire);
  return a && b ? b/a : 1;
}
// Items that wear faster with towing, off road, dust or lots of short trips
const SEVERE_KEYS = ["airfilt","cabin","diffs","atf","grease"];
const effMiles = s => S.vehicle.use==="severe" && SEVERE_KEYS.includes(s.key) ? Math.round(s.miles/2) : s.miles;
const VIN_YEARS = {A:2010,B:2011,C:2012,D:2013,E:2014,F:2015,G:2016,H:2017,J:2018,K:2019,L:2020,M:2021,N:2022,P:2023,R:2024,S:2025,T:2026};

// ---------- Live data ----------
const L = {};
let knockEvents = 0, knockArmed = true, heardEvents = 0;

// ---------- Logging ----------
const logLines = [];
function log(msg){
  logLines.push(new Date().toLocaleTimeString()+"  "+msg);
  if(logLines.length > 200) logLines.shift();
  const el = document.getElementById("log");
  if(el){ el.textContent = logLines.join("\n"); el.scrollTop = el.scrollHeight; }
}
