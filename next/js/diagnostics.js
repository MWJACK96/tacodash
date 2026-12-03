"use strict";
/* =====================================================================
   Diagnostics: trouble codes, freeze frame, knock, technician report, smog
   What's wrong with the truck, and the evidence to show a technician.
   ===================================================================== */

/* =====================================================================
   Trouble codes and readiness
   ===================================================================== */
const DTC_TEXT = {
  P0011:"Bank 1 intake cam timing over advanced", P0021:"Bank 2 intake cam timing over advanced",
  P0101:"Airflow sensor range/performance", P0102:"Airflow sensor low", P0103:"Airflow sensor high",
  P0128:"Coolant thermostat below regulating temp", P0171:"System too lean, bank 1", P0174:"System too lean, bank 2",
  P0172:"System too rich, bank 1", P0175:"System too rich, bank 2", P0300:"Random misfire",
  P0301:"Cylinder 1 misfire", P0302:"Cylinder 2 misfire", P0303:"Cylinder 3 misfire",
  P0304:"Cylinder 4 misfire", P0305:"Cylinder 5 misfire", P0306:"Cylinder 6 misfire",
  P0327:"Knock sensor 1 circuit low", P0328:"Knock sensor 1 circuit high",
  P0332:"Knock sensor 2 circuit low", P0333:"Knock sensor 2 circuit high",
  P0420:"Catalyst efficiency low, bank 1", P0430:"Catalyst efficiency low, bank 2",
  P0441:"EVAP purge flow", P0442:"EVAP small leak", P0455:"EVAP large leak", P0456:"EVAP very small leak",
  P0500:"Vehicle speed sensor", P0505:"Idle control system", P0606:"Engine computer fault",
  P0705:"Trans range sensor", P0711:"Trans fluid temp sensor range", P0741:"Torque converter clutch stuck off",
  P2195:"A/F sensor stuck lean, bank 1", P2197:"A/F sensor stuck lean, bank 2",
  P2238:"A/F sensor circuit low, bank 1", P2241:"A/F sensor circuit low, bank 2",
  P2441:"Secondary air switching valve stuck closed", P2440:"Secondary air switching valve stuck open",
  P0418:"Secondary air pump relay", C1201:"Engine control system malfunction (traction)",
};
function decodeDtcs(data){
  const codes = [];
  if(!data) return codes;
  let d = data;
  if(d.length % 2 === 1) d = d.slice(1);   // CAN replies start with a count byte
  for(let i=0;i+1<d.length;i+=2){
    const a=d[i], b=d[i+1];
    if(a===0 && b===0) continue;
    const sys = "PCBU"[a>>6];
    codes.push(sys + ((a>>4)&3) + (a&15).toString(16).toUpperCase() + b.toString(16).toUpperCase().padStart(2,"0"));
  }
  return codes;
}
async function readHealth(elm){
  const stored  = decodeDtcs(dataAfter(toBytes(await elm.cmd("03", 4000)), 0x43));
  const pending = decodeDtcs(dataAfter(toBytes(await elm.cmd("07", 4000)), 0x47));
  const perm    = decodeDtcs(dataAfter(toBytes(await elm.cmd("0A", 4000)), 0x4A));
  L.dtcs = [...stored.map(c=>({c, t:"Stored"})),
            ...pending.filter(c=>!stored.includes(c)).map(c=>({c, t:"Pending"})),
            ...perm.map(c=>({c, t:"Permanent"}))];
  for(const c of ["0130","0131"]) await readPid(elm, c);
  await readFreeze(elm);
  const cal = dataAfter(toBytes(await elm.cmd("0904", 5000)), 0x49, 0x04);
  if(cal && cal.length > 1){
    const body = cal.length % 16 === 1 ? cal.slice(1) : cal;
    const ids = [];
    for(let i=0;i<body.length;i+=16){ const t = body.slice(i,i+16).filter(b=>b>=32&&b<127).map(b=>String.fromCharCode(b)).join("").trim(); if(t) ids.push(t); }
    L.calIds = ids;
  }
  const r = dataAfter(toBytes(await elm.cmd("0101")), 0x41, 0x01);
  if(r && r.length >= 4) L.ready = decodeReadiness(r);
  L.healthAt = Date.now();
}
function decodeReadiness(d){
  const [A,B,C,D] = d;
  const mons = [];
  const add = (name, sup, inc) => { if(sup) mons.push({name, done:!inc}); };
  add("Misfire", B&1, B&16); add("Fuel system", B&2, B&32); add("Components", B&4, B&64);
  const names = ["Catalyst","Heated catalyst","EVAP system","Secondary air","A/C","O2 / A/F sensors","O2 sensor heaters","EGR / VVT"];
  names.forEach((n,i) => add(n, C&(1<<i), D&(1<<i)));
  return {mil: !!(A&128), count: A&127, mons};
}


/* =====================================================================
   Freeze frame (Mode 02): the truck's snapshot from when a code set
   ===================================================================== */
const FF_PIDS = ["04","05","06","07","08","09","0C","0D","0E","0F","10","11"];
const FF_LABELS = {coolant:["Coolant","°F",0], rpm:["RPM","",0], mph:["Speed","mph",0], load:["Engine load","%",0],
  timing:["Timing","°",1], iat:["Intake air","°F",0], maf:["Airflow","g/s",1], tps:["Throttle","%",0],
  stft1:["Short trim B1","%",1], ltft1:["Long trim B1","%",1], stft2:["Short trim B2","%",1], ltft2:["Long trim B2","%",1]};
function decodeFreeze(dtcBytes, pidReplies){
  // dtcBytes: data after "42 02" (frame, A, B). pidReplies: {pidHex: data after "42 pid" incl. frame byte}
  if(!dtcBytes || dtcBytes.length < 3) return null;
  const code = decodeDtcs([dtcBytes[1], dtcBytes[2]])[0];
  if(!code) return null;
  const values = {};
  for(const [hex, d] of Object.entries(pidReplies)){
    const def = PIDS["01"+hex]; if(!def || !d || d.length < 2) continue;
    const v = def.f(d.slice(1)); if(isFinite(v)) values[def.key] = +v.toFixed(2);
  }
  return {code, values};
}
async function readFreeze(elm){
  const dtc = dataAfter(toBytes(await elm.cmd("020200", 4000)), 0x42, 0x02);
  if(!dtc || dtc.length < 3 || (dtc[1]===0 && dtc[2]===0)){ L.freeze = null; return; }
  const replies = {};
  for(const hex of FF_PIDS){
    replies[hex] = dataAfter(toBytes(await elm.cmd("02"+hex+"00", 3000)), 0x42, parseInt(hex,16));
  }
  const ff = decodeFreeze(dtc, replies);
  if(ff){ ff.readAt = new Date().toISOString(); ff.odo = Math.round(S.odo); L.freeze = ff; S.freeze = ff; save(); log("Freeze frame read for "+ff.code); }
}
function renderFreeze(){
  const ff = L.freeze || S.freeze, el = $("ffBox"); if(!el) return;
  if(!ff){ el.innerHTML = `<div class="mon muted">No freeze frame stored. The truck saves one when a code sets the check engine light.</div>`; return; }
  const live = !!L.freeze;
  el.innerHTML = `<div class="mon"><b>Conditions when ${ff.code} set</b><span class="muted" style="font-size:13px">${live?"Read just now":"Saved "+new Date(ff.readAt).toLocaleDateString()}</span></div>` +
    Object.entries(FF_LABELS).filter(([k])=>ff.values[k]!=null).map(([k,[n,u,nd]])=>`<div class="mon"><span>${n}</span><b>${(+ff.values[k]).toFixed(nd)} ${u}</b></div>`).join("");
}

/* =====================================================================
   Knock event snapshots
   ===================================================================== */
const KNOCK_KEYS = [["mph","mph",0],["rpm","rpm",0],["load","% load",0],["tps","% throttle",0],["timing","° timing",1],
  ["coolant","°F coolant",0],["iat","°F intake",0],["trans","°F trans",0],["stft1","B1 short",1],["ltft1","B1 long",1],["stft2","B2 short",1],["ltft2","B2 long",1],["volts","V",1]];
const Knock = {
  buf: [],          // last 15 seconds of conditions, one sample per second
  init(){ setInterval(() => this.tick(), 1000); },
  tick(){
    if(App.mode === "off") return;
    const s = {at:Date.now()};
    for(const [k] of KNOCK_KEYS) if(L[k]!=null && isFinite(L[k])) s[k] = +(+L[k]).toFixed(1);
    this.buf.push(s); if(this.buf.length > 15) this.buf.shift();
  },
  // source: "auto" when knock watch sees timing drop below 0°, "heard" when you tap I hear knock
  snap(source="auto"){
    const e = {at:new Date().toISOString(), odo:+S.odo.toFixed(1), demo: App.mode==="demo", source};
    for(const [k] of KNOCK_KEYS) if(L[k]!=null && isFinite(L[k])) e[k] = +(+L[k]).toFixed(1);
    S.knockLog.push(e); if(S.knockLog.length > 100) S.knockLog.shift(); save(); this.render();
    return e;
  },
  // You heard it: save the moment now, then look at timing 10 s before to 5 s after
  heard(){
    const e = this.snap("heard");
    heardEvents++;
    const auto0 = knockEvents, t0 = Date.now();
    log(`Heard knock at ${e.mph!=null?e.mph.toFixed(0)+" mph, ":""}${e.rpm!=null?e.rpm.toFixed(0)+" rpm":""}${App.mode==="off"?" (adapter not connected)":""}`);
    const btn = $("btnHear");
    if(btn){ btn.classList.add("saved"); $("hearText").textContent = "Saved · watching 5 sec"; $("hearSub").textContent = App.mode==="off" ? "Not connected: time saved, no truck data" : "Keep driving normally"; }
    const before = this.buf.slice(-10);
    setTimeout(() => {
      const win = before.concat(this.buf.filter(s => s.at > t0));
      const tim = win.map(s => s.timing).filter(v => v != null);
      if(tim.length){
        e.timingMin = Math.min(...tim); e.timingMax = Math.max(...tim);
        // ECU pulled timing if it went to 0° or below, or dropped 8° or more inside the window
        e.ecuPulled = e.timingMin <= 0 || (e.timingMax - e.timingMin) >= 8;
      }
      e.autoNearby = knockEvents > auto0 || S.knockLog.some(x => x !== e && x.source !== "heard" && Math.abs(Date.parse(x.at) - Date.parse(e.at)) < 15000);
      save(); this.render();
      if(btn){
        $("hearText").textContent = "Saved ✓";
        $("hearSub").textContent = tim.length ? (e.ecuPulled ? `ECU pulled timing (low ${e.timingMin.toFixed(1)}°)` : `No timing pulled (low ${e.timingMin.toFixed(1)}°)`) : "Saved without timing data";
        setTimeout(() => { btn.classList.remove("saved"); $("hearText").textContent = "I hear knock"; $("hearSub").textContent = `${heardEvents} tagged this drive · tap the moment you hear it`; }, 4000);
      }
    }, 5000);
  },
  clear(){ S.knockLog = []; save(); this.render(); },
  line(e){
    const t = new Date(e.at);
    const tag = e.source === "heard" ? "Heard" : "Auto";
    const win = e.source === "heard" && e.timingMin != null ? ` · ${e.ecuPulled ? "ECU pulled timing" : "no timing pulled"} (${e.timingMin.toFixed(1)}° to ${e.timingMax.toFixed(1)}°)` : "";
    return `${tag} · ${t.toLocaleDateString()} ${t.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})} · ${e.mph!=null?e.mph.toFixed(0)+" mph":""} · ${e.rpm!=null?e.rpm.toFixed(0)+" rpm":""} · ${e.load!=null?e.load.toFixed(0)+"% load":""} · timing ${e.timing!=null?e.timing.toFixed(1)+"°":"?"} · intake ${e.iat!=null?e.iat.toFixed(0)+"°F":"?"} · coolant ${e.coolant!=null?e.coolant.toFixed(0)+"°F":"?"}${win}`;
  },
  render(){
    const el = $("knockList"); if(!el) return;
    const log = S.knockLog.slice().reverse();
    el.innerHTML = log.length ? `<div class="card" style="padding:0">${log.slice(0,10).map(e=>`<div class="mon" style="font-size:14px"><span>${this.line(e)}${e.demo?" <span class='muted'>(demo)</span>":""}</span></div>`).join("")}</div>
      <div class="row"><span class="muted">${log.length} saved${log.length>10?", showing the latest 10":""}</span><button class="ghost" onclick="Knock.clear()" style="margin-left:auto">Clear</button></div>`
      : `<p class="muted">None yet. Each time knock watch fires, or you tap I hear knock on the Drive tab, the conditions at that moment are saved here for your technician.</p>`;
  },
  csv(){
    const cols = [["at","Time"],["source","Source"],["odo","Odometer mi"],...KNOCK_KEYS.map(([k,u])=>[k,u]),["timingMin","Timing low in window"],["timingMax","Timing high in window"],["ecuPulled","ECU pulled timing"],["autoNearby","Knock watch fired nearby"]];
    return [cols.map(c=>c[1]).join(","), ...S.knockLog.map(e=>cols.map(([k])=>e[k] ?? (k==="source"?"auto":"")).join(","))].join("\n");
  },
};

/* =====================================================================
   Technician report
   ===================================================================== */
const Tech = {
  text(){
    const V = S.vehicle, f = (v,nd=0)=> v==null?"n/a":(+v).toFixed(nd);
    const ff = L.freeze || S.freeze;
    const lines = [
      `TACODASH REPORT FOR TECHNICIAN  (${new Date().toLocaleString()})`,
      ``,
      `Vehicle: ${V.year} ${V.model}, ${V.engine}, ${V.trans}, ${V.drive}`,
      `VIN: ${V.vin || "not read yet"}${V.vinRead ? " (read from vehicle)" : ""}`,
      `Odometer: about ${Math.round(S.odo).toLocaleString()} mi`,
      `Tires: ${V.tire} (stock ${V.stockTire})`,
      `ECM calibration ID: ${(L.calIds||[]).join(", ") || "not read yet"}${(L.calIds||[]).map(id=>KNOCK_CAL[id]?" ("+KNOCK_CAL[id]+")":"").join("")}`,
      ``,
      `Trouble codes: ${(L.dtcs||[]).length ? L.dtcs.map(d=>`${d.c} ${d.t.toLowerCase()} (${DTC_TEXT[d.c]||"see service info"})`).join("; ") : "none read"}`,
      ``,
      ff ? `Freeze frame for ${ff.code} (read ${new Date(ff.readAt).toLocaleDateString()}):` : `Freeze frame: none stored`,
      ...(ff ? Object.entries(FF_LABELS).filter(([k])=>ff.values[k]!=null).map(([k,[n,u,nd]])=>`  ${n}: ${(+ff.values[k]).toFixed(nd)} ${u}`) : []),
      ``,
      `Knock you heard and tagged (I hear knock button): ${S.knockLog.filter(e=>!e.demo && e.source==="heard").length}`,
      `  Of those, ECU pulled timing within 10 s before to 5 s after: ${S.knockLog.filter(e=>!e.demo && e.source==="heard" && e.ecuPulled).length}`,
      ...S.knockLog.filter(e=>!e.demo && e.source==="heard").slice(-15).map(e=>"  "+this.plain(e)),
      ``,
      `Knock watch events (timing below 0° under light to medium load, engine warm): ${S.knockLog.filter(e=>!e.demo && e.source!=="heard").length}`,
      ...S.knockLog.filter(e=>!e.demo && e.source!=="heard").slice(-15).map(e=>"  "+this.plain(e)),
    ];
    const dy = S.dyno.find(d=>!d.demo);
    if(dy) lines.push(``, `Dyno estimate (${new Date(dy.at).toLocaleDateString()}): ${dy.peakWhp.toFixed(0)} whp at ${dy.peakHpRpm} rpm, about ${dy.peakHp.toFixed(0)} hp at the crank (${dy.pctOfRated.toFixed(0)}% of factory at that rpm)`);
    if(Rec.last){ lines.push(``, `LAST RECORDED DRIVE`, Rec.summaryText(Rec.last)); }
    lines.push(``, `Note: TacoDash reads generic OBD2 data plus Toyota Mode 21 transmission temps. Please confirm with Techstream (knock feedback and knock correction learned values) and check whether a newer calibration supersedes T-SB-0044-14.`);
    return lines.join("\n");
  },
  plain(e){ return Knock.line(e).replace(/ · /g, ", "); },
  async share(){
    const text = this.text(), d = new Date(), base = `tacodash-tech-report-${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    const files = [new File([text], base+".txt", {type:"text/plain"})];
    if(S.knockLog.some(e=>!e.demo)) files.push(new File([Knock.csv()], base+"-knock-events.csv", {type:"text/csv"}));
    if(Rec.last) files.push(new File([Rec.csv(Rec.last)], Rec.fileBase(Rec.last)+".csv", {type:"text/csv"}));
    try{
      if(navigator.canShare && navigator.canShare({files})){ await navigator.share({files, title:"TacoDash report", text}); return; }
      if(navigator.share){ await navigator.share({title:"TacoDash report", text}); return; }
    }catch(e){ if(e.name==="AbortError") return; log("Share failed: "+e.message); }
    files.forEach(f => Rec.download(f));
    App.alert("Saved", "Your browser couldn't open the share sheet, so the report was downloaded instead. You can also print it or email it from Files.");
  },
};

/* =====================================================================
   Smog pre-check (California BAR OBD standards, 2000+ gasoline)
   ===================================================================== */
const CONTINUOUS = ["Misfire","Fuel system","Components"];   // ignored by BAR on gas vehicles
function smogCheck(){
  if(!L.ready) return null;
  const fail = [], warn = [];
  if(L.ready.mil) fail.push("Check engine light is commanded on");
  const inc = L.ready.mons.filter(m => !m.done && !CONTINUOUS.includes(m.name));
  inc.filter(m => m.name !== "EVAP system").forEach(m => fail.push(`${m.name} monitor incomplete`));
  if(inc.some(m => m.name === "EVAP system")) warn.push("EVAP monitor incomplete. Allowed today, but BAR is phasing in a rule that every monitor must be complete");
  const perm = (L.dtcs||[]).filter(d => d.t==="Permanent");
  if(perm.length){
    const exempt = (L.warmups||0) >= 15 && (L.dist||0) >= 200;
    if(exempt) warn.push(`Permanent code ${perm.map(d=>d.c).join(", ")} present, but ignored because you've driven 200+ miles and 15+ warm ups since codes were cleared`);
    else fail.push(`Permanent code ${perm.map(d=>d.c).join(", ")} present`);
  }
  const stored = (L.dtcs||[]).filter(d=>d.t==="Stored");
  if(stored.length && !L.ready.mil) warn.push(`Stored code ${stored.map(d=>d.c).join(", ")} without the light on. Fix it before your test`);
  const pend = (L.dtcs||[]).filter(d=>d.t==="Pending");
  if(pend.length) warn.push(`Pending code ${pend.map(d=>d.c).join(", ")} could turn on the light soon`);
  if(L.dist!=null && L.dist < 200) warn.push(`Codes were cleared ${Math.round(L.dist)} miles ago. Monitors may still be resetting`);
  return {verdict: fail.length ? "fail" : warn.length ? "risk" : "pass", fail, warn};
}
const KNOCK_CAL = {"30480000":"Original calibration. Spark knock update (T-SB-0044-14) NOT applied", "30480100":"Spark knock update (T-SB-0044-14) applied"};
