"use strict";
/* =====================================================================
   Screens: draws the tiles and lists on every tab
   Reads live data and saved state, never talks to the truck.
   ===================================================================== */

/* =====================================================================
   Rendering
   ===================================================================== */
const $ = id => document.getElementById(id);
const localDate = (d=new Date()) => new Date(d.getTime()-d.getTimezoneOffset()*6e4).toISOString().slice(0,10);
const fmt = (v, nd=0) => v==null || !isFinite(v) ? "--" : v.toFixed(nd);
function setTile(id, v, nd, level){
  const el = $(id); if(!el) return;
  el.querySelector(".val span").textContent = fmt(v, nd);
  el.classList.toggle("warn", level==="warn"); el.classList.toggle("bad", level==="bad");
}
const lvl = (v, warn, bad) => v==null ? null : v>=bad ? "bad" : v>=warn ? "warn" : null;

function render(){
  const running = (L.rpm||0) > 400;
  $("odo").textContent = Math.round(S.odo).toLocaleString()+" mi";
  $("clock").textContent = new Date().toLocaleTimeString([], {hour:"numeric", minute:"2-digit"});

  setTile("t-coolant", L.coolant, 0, lvl(L.coolant, LIMITS.coolantWarn, LIMITS.coolantBad));
  setTile("t-trans", L.trans, 0, lvl(L.trans, LIMITS.transWarn, LIMITS.transBad));
  $("transSub").textContent = L.trans!=null ? "Normal 160 to 200" : (App.mode==="obd" ? (S.transProfile? "Waiting…" : "Not available on this truck yet") : "Connect to read");
  const vLow = running ? LIMITS.voltsLowRun : LIMITS.voltsLowOff;
  setTile("t-volts", L.volts, 1, L.volts==null?null: (L.volts<vLow-0.6||L.volts>LIMITS.voltsHigh)?"bad": L.volts<vLow?"warn":null);
  setTile("t-speed", L.mph, 0); setTile("t-rpm", L.rpm, 0);
  const F = S.fuel;
  const lf0 = F.fills[F.fills.length-1];
  const mpgBest = lf0 ? lf0.mpg : mpgOf(F.lifeMi, F.lifeGal) || mpgOf(F.tripMi, F.tripGal);
  // Range: the truck does not report fuel level, so count gallons burned since the last full fill up
  const tank = +S.vehicle.tank || 21.1;
  let galLeft = null, how = "";
  if(L.fuel != null){ galLeft = L.fuel/100*tank; how = `${Math.round(L.fuel)}% in tank`; }
  else if(F.fillOdo != null){ galLeft = Math.max(0, tank - F.fillGal); how = `About ${galLeft.toFixed(1)} of ${tank} gal left`; }
  const range = galLeft != null && mpgBest ? galLeft * mpgBest : null;
  setTile("t-fuel", range, 0, range!=null && galLeft < tank*0.15 ? "warn" : null);
  $("rangeSub").textContent = range==null ? (F.fillOdo==null ? "Tap after a fill up to start" : "Drive a bit to learn your MPG") : how;
  const V = S.vehicle, vy = V.vinRead ? VIN_YEARS[V.vinRead[9]] : null;
  $("vehBox").innerHTML = `<b style="color:var(--text);font-size:17px">${V.name?V.name+" · ":""}${V.year} ${V.model}</b><br>
    ${V.engine} · ${V.trans} · ${V.drive}<br>
    Tires: ${V.tire}${Math.abs(tireFactor()-1)>0.005?` (speed and miles corrected ${((tireFactor()-1)*100).toFixed(1)}%)`:" (stock)"} · Tank ${V.tank} gal · ${V.use==="severe"?"Severe use intervals":"Normal use intervals"}<br>
    VIN: ${V.vin||"will be read when you connect"}${V.vinRead?` <span class="ok">✓ read from truck${vy?`, model year ${vy}`:""}</span>`:""}`;
  setTile("t-mpg", mpgOf(F.tripMi, F.tripGal), 1);
  $("mpgSub").textContent = L.mpgNow!=null ? `Now ${L.mpgNow.toFixed(1)}` : L.gph!=null ? `Idle ${L.gph.toFixed(2)} gal/hr` : "Now --";
  setTile("t-mpgTrip", mpgOf(F.tripMi, F.tripGal), 1);
  $("tripSub").textContent = `${F.tripMi.toFixed(1)} mi · ${F.tripGal.toFixed(2)} gal`;
  setTile("t-mpgLife", mpgOf(F.lifeMi, F.lifeGal), 1);
  $("lifeSub").textContent = `${Math.round(F.lifeMi).toLocaleString()} mi tracked`;
  const lf = F.fills[F.fills.length-1];
  setTile("t-mpgFill", lf ? lf.mpg : null, 1);
  $("fillSub").textContent = lf ? `${lf.gal} gal on ${new Date(lf.date+"T12:00").toLocaleDateString()}` : "Log a fill up to measure";
  $("calSub").textContent = F.fills.length ? `Accuracy tuned by ${F.fills.length} fill up${F.fills.length>1?"s":""}` : "Log fill ups to make MPG more accurate";

  setTile("t-timing", L.timing, 1, running && L.timing!=null && L.timing<0 ? "warn" : null);
  setTile("t-load", L.load, 0); setTile("t-iat", L.iat, 0); setTile("t-maf", L.maf, 1);
  setTile("t-tps", L.tps, 0);
  setTile("t-hp", L.hp, 0); setTile("t-tq", L.tq, 0);
  $("hpSub").textContent = `Peak this drive ${peakHp ? Math.round(peakHp)+" hp" : "--"}${L.hpMaf!=null && (L.tps||0)>80 ? " · airflow est "+Math.round(L.hpMaf) : ""}`; setTile("t-baro", L.baro, 1);
  setTile("t-tconv", L.tconv, 0, lvl(L.tconv, LIMITS.transWarn+10, LIMITS.transBad+10));
  for(const b of [1,2]){
    const s=L["stft"+b], l=L["ltft"+b], tot = s==null?null: s+(l||0);
    setTile("t-trim"+b, tot, 1, tot==null?null: Math.abs(tot)>=LIMITS.trimBad?"bad": Math.abs(tot)>=LIMITS.trimWarn?"warn":null);
    $("trim"+b+"Sub").textContent = `short ${fmt(s,1)} / long ${fmt(l,1)}`;
  }
  $("knockSub").textContent = `Knock watch: ${knockEvents} event${knockEvents===1?"":"s"} this drive`;

  // Drive banner: anything urgent
  const alerts = [];
  if((L.coolant||0) >= LIMITS.coolantBad) alerts.push("Engine running hot");
  if((L.trans||0) >= LIMITS.transBad) alerts.push("Transmission fluid hot: ease off");
  const stored = (L.dtcs||[]).filter(d=>d.t==="Stored");
  if(stored.length) alerts.push("Check engine: "+stored.map(d=>d.c).join(", "));
  const due = svcStatus().filter(s=>s.due);
  $("driveBanner").innerHTML = alerts.length
    ? `<div class="banner bad">⚠ ${alerts.join(" · ")}</div>`
    : due.length ? `<div class="banner ok" style="color:var(--warn)">Service due: ${due.map(s=>s.name).join(", ")}</div>` : "";

  renderHealth(); renderSmog(); renderFreeze(); renderService();
}

function renderHealth(){
  const dtcs = L.dtcs;
  if(dtcs){
    $("dtcBody").innerHTML = dtcs.length ? dtcs.map(d=>`<tr><td><b>${d.c}</b></td><td class="${d.t==="Pending"?"warnc":"badc"}">${d.t}</td><td>${DTC_TEXT[d.c]||"Look up this code"}</td></tr>`).join("")
      : `<tr><td colspan="3" class="ok">No trouble codes</td></tr>`;
    const stored = dtcs.filter(d=>d.t==="Stored").length;
    $("dtcBanner").innerHTML = stored ? `<div class="banner bad">Check engine light: ${stored} code${stored>1?"s":""}</div>`
      : dtcs.length ? `<div class="banner ok" style="color:var(--warn)">${dtcs.length} pending code${dtcs.length>1?"s":""} <small>Not yet setting the check engine light</small></div>`
      : `<div class="banner ok">All clear</div>`;
  }
  if(L.ready){
    const inc = L.ready.mons.filter(m=>!m.done).length;
    $("readyBox").innerHTML = `<div class="mon" style="flex-wrap:wrap;gap:4px 12px"><b>${inc===0?"All monitors complete":`${inc} incomplete`}</b><span class="muted" style="font-size:13px">Misfire, fuel and components run constantly</span></div>`
      + L.ready.mons.map(m=>`<div class="mon"><span>${m.name}</span><span class="${m.done?"ok":"warnc"}">${m.done?"Complete":"Incomplete"}</span></div>`).join("");
  }
}

function renderSmog(){
  const r = smogCheck();
  if(!r){ $("smogBox").innerHTML = ""; return; }
  const head = {pass:["ok","✓ Smog pre-check: likely PASS"], risk:["warnc","Smog pre-check: likely PASS, with risks"], fail:["badc","✕ Smog pre-check: would FAIL"]}[r.verdict];
  $("smogBox").innerHTML = `<div class="card" style="border-color:${r.verdict==="fail"?"var(--bad)":r.verdict==="risk"?"var(--warn)":"var(--ok)"}">
    <div class="${head[0]}" style="font-size:22px;font-weight:800">${head[1]}</div>
    ${r.fail.map(t=>`<div class="badc" style="margin-top:8px">✕ ${t}</div>`).join("")}
    ${r.warn.map(t=>`<div class="warnc" style="margin-top:8px">! ${t}</div>`).join("")}
    ${r.verdict==="pass"?`<div class="muted" style="margin-top:8px">No check engine light, no permanent codes, and every required monitor is complete.</div>`:""}
  </div>`;
  if(L.calIds) $("calBox").innerHTML = L.calIds.map(id=>`<div class="mon"><span>Calibration ID <b>${id}</b></span><span class="${KNOCK_CAL[id]?(id.endsWith("100")?"ok":"warnc"):"muted"}">${KNOCK_CAL[id]||"Not listed in the knock bulletin"}</span></div>`).join("");
}

function monthsSince(iso){ if(!iso) return 0; const a=new Date(iso), b=new Date(); return (b.getFullYear()-a.getFullYear())*12 + (b.getMonth()-a.getMonth()) + (b.getDate()-a.getDate())/30; }
function svcStatus(){
  return S.services.map(s=>{
    if(s.lastMiles==null) return {...s, never:true, used:1, due:false, left:null};
    const miles = effMiles(s);
    const usedMi = (S.odo - s.lastMiles)/miles;
    const usedMo = s.months ? monthsSince(s.lastDate)/s.months : 0;
    const used = Math.max(usedMi, usedMo);
    return {...s, miles, never:false, used, due: used>=1, soon: used>=0.85, left: miles-(S.odo-s.lastMiles), byTime: usedMo>usedMi};
  }).sort((a,b)=> (b.due-a.due) || (a.never-b.never) || (b.used-a.used));
}
function renderService(){
  $("odoSource").textContent = App.mode==="obd" ? "Miles counting from the truck" : S.gps ? "Miles counting from GPS when the adapter is off" : "";
  $("svcList").innerHTML = svcStatus().map(s=>{
    const left = s.never ? "Not set" : s.due ? (s.byTime?"Due (time)":"Due") : Math.round(s.left).toLocaleString()+" mi";
    const meta = s.never ? "Tap Done, or Edit to enter when it was last done"
      : `Last ${Math.round(s.lastMiles).toLocaleString()} mi · ${new Date(s.lastDate+"T12:00").toLocaleDateString()} · every ${s.miles.toLocaleString()} mi${s.months?` / ${s.months} mo`:""}${S.vehicle.use==="severe"&&SEVERE_KEYS.includes(s.key)?" (severe use)":""}`;
    return `<div class="svc ${s.due?"due":s.soon?"soon":""}">
      <div><div class="name">${s.name}</div><div class="meta">${meta}</div>
        ${s.never?"":`<div class="bar"><i style="width:${Math.min(100,s.used*100).toFixed(0)}%;background:${s.due?"var(--bad)":s.soon?"var(--warn)":"var(--accent)"}"></i></div>`}</div>
      <div class="left">${left}</div>
      <div class="row" style="margin:0"><button onclick="App.done('${s.key}')">Done</button><button class="ghost" onclick="App.editService('${s.key}')">Edit</button></div>
    </div>`;
  }).join("");
}
