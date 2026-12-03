"use strict";
/* =====================================================================
   Recorder and trip upload: records drives, saves CSVs, sends to Google Drive
   
   ===================================================================== */

/* =====================================================================
   Drive recorder: 1 sample per second, summary, share
   ===================================================================== */
const REC_COLS = [
  ["time","Time"],["t","Seconds"],["odo","Odometer mi"],["mph","Speed mph"],["rpm","RPM"],["load","Load %"],["tps","Throttle %"],
  ["maf","Airflow g/s"],["coolant","Coolant F"],["iat","Intake air F"],["trans","Trans fluid F"],["tconv","Torque conv F"],
  ["timing","Timing deg"],["stft1","STFT B1 %"],["ltft1","LTFT B1 %"],["stft2","STFT B2 %"],["ltft2","LTFT B2 %"],
  ["volts","Battery V"],["voltsRaw","Battery V adapter raw"],["fuel","Fuel level %"],["mpgNow","Instant MPG"],["gph","Fuel gal/hr"],["knock","Knock events"],["heard","Heard knock"],
];
const Rec = {
  on:false, rows:[], t0:0, timer:null, startOdo:0, startGal:0, startKnock:0, last:null,
  init(){
    this.last = store.get("lastRec", null);
    const live = store.get("recLive", null);     // recover a drive interrupted by the app closing
    if(live && live.rows && live.rows.length > 10){ this.last = this.summarize(live); store.set("lastRec", this.last); Sync.send(this.last); }
    store.set("recLive", null);
    this.renderBox();
  },
  toggle(){ this.on ? this.stop() : this.start(); },
  start(auto=false){
    if(App.mode === "off"){ App.alert("Connect first", "Connect your adapter on the Setup tab (or start demo mode), then tap Record."); return; }
    this.auto = auto; this.zeroSince = null; this.on = true; this.rows = []; this.t0 = Date.now();
    this.startOdo = S.odo; this.startGal = S.fuel.lifeGal; this.startKnock = knockEvents; this.startHeard = heardEvents;
    this.timer = setInterval(() => this.sample(), 1000);
    $("recBtn").classList.add("rec"); log("Recording started");
  },
  sample(){
    if(App.mode === "off") return;   // adapter dropped; keep waiting (auto trips stop after a grace period)
    if(this.auto && App.mode === "obd"){   // engine off while the adapter stays powered
      if(L.rpm != null && L.rpm < 100){ this.zeroSince = this.zeroSince || Date.now(); if(Date.now()-this.zeroSince > 120000){ this.stop({auto:true, reason:"engine off"}); return; } }
      else this.zeroSince = null;
    }
    const t = Math.round((Date.now()-this.t0)/1000);
    const r = {time:new Date().toLocaleTimeString([], {hour12:false}), t, odo:+S.odo.toFixed(2), knock:knockEvents-this.startKnock, heard:heardEvents-this.startHeard};
    for(const [k] of REC_COLS) if(r[k]===undefined) r[k] = L[k]!=null && isFinite(L[k]) ? +(+L[k]).toFixed(k==="volts"||k==="odo"?2:1) : "";
    this.rows.push(r);
    if(this.rows.length % 30 === 0) store.set("recLive", this.pack());
    $("recText").textContent = `${Math.floor(t/60)}:${String(t%60).padStart(2,"0")}`;
  },
  pack(){ return {start:this.t0, end:Date.now(), rows:this.rows, miles:S.odo-this.startOdo, gal:S.fuel.lifeGal-this.startGal,
    dtcs:(L.dtcs||[]).map(d=>d.c+" ("+d.t+")"), calIds:L.calIds||[], vin:S.vehicle.vin, smog:smogCheck()?.verdict||null, demo: App.mode==="demo"}; },
  stop(opts={}){
    clearInterval(this.timer); this.on = false; this.zeroSince = null; clearTimeout(this.dropTimer); this.dropTimer = null;
    $("recBtn").classList.remove("rec"); $("recText").textContent = "Record";
    store.set("recLive", null);
    const minRows = opts.auto ? 60 : 5;   // auto trips under a minute are just key cycles
    if(this.rows.length < minRows){ if(!opts.auto) App.alert("Too short", "That recording was under 5 seconds, so it wasn't saved."); else log("Auto trip under a minute, not saved"); return; }
    this.last = this.summarize(this.pack()); store.set("lastRec", this.last);
    log("Recording saved: "+this.rows.length+" samples"+(opts.reason?" ("+opts.reason+")":"")); this.renderBox();
    Sync.send(this.last);
    if(!opts.auto) this.showSummary();
  },
  summarize(p){
    const rows = p.rows, warm = rows.filter(r => r.coolant!=="" && r.coolant > 170);
    const avg = (a, k) => { const v = a.map(r=>r[k]).filter(x=>x!==""); return v.length ? v.reduce((x,y)=>x+y,0)/v.length : null; };
    const mx  = (a, k) => { const v = a.map(r=>r[k]).filter(x=>x!==""); return v.length ? Math.max(...v) : null; };
    const mn  = (a, k) => { const v = a.map(r=>r[k]).filter(x=>x!==""); return v.length ? Math.min(...v) : null; };
    const total = (a, b) => ({b1: avg(a,"stft1")!=null ? avg(a,"stft1")+(avg(a,"ltft1")||0) : null, b2: avg(a,"stft2")!=null ? avg(a,"stft2")+(avg(a,"ltft2")||0) : null, n:a.length, lt1:avg(a,"ltft1"), lt2:avg(a,"ltft2")});
    const idle   = warm.filter(r => r.mph!=="" && r.mph < 1 && r.rpm < 1000);
    const rev    = warm.filter(r => r.mph!=="" && r.mph < 1 && r.rpm >= 2200 && r.rpm <= 2800);
    const cruise = warm.filter(r => r.mph >= 35 && r.load >= 15 && r.load <= 60);
    const running = rows.filter(r => r.rpm > 400);
    const sum = {
      start: p.start, end: p.end, samples: rows.length, minutes: (p.end-p.start)/60000,
      miles: p.miles, mpg: p.gal > 0.05 ? p.miles/p.gal : null,
      coolantMax: mx(rows,"coolant"), transMax: mx(rows,"trans"), tconvMax: mx(rows,"tconv"),
      voltsMin: mn(running,"volts"), voltsAvg: avg(running,"volts"), iatMax: mx(rows,"iat"),
      knock: rows.length ? rows[rows.length-1].knock : 0, heard: rows.length ? (rows[rows.length-1].heard||0) : 0, timingMin: mn(warm.filter(r=>r.rpm>1100),"timing"),
      idle: total(idle), rev: total(rev), cruise: total(cruise),
      dtcs: p.dtcs, calIds: p.calIds, vin: p.vin, smog: p.smog, demo: !!p.demo, rows,
    };
    return sum;
  },
  summaryText(s){
    const f = (v, nd=0, u="") => v==null ? "n/a" : v.toFixed(nd)+u;
    const tr = (c, name) => c.n < 5 ? `${name}: not enough data` : `${name} (${c.n}s): B1 ${f(c.b1,1,"%")} (long ${f(c.lt1,1,"%")}), B2 ${f(c.b2,1,"%")} (long ${f(c.lt2,1,"%")})`;
    const V = S.vehicle;
    return [
      `TacoDash drive report: ${V.year} ${V.model} ${V.engine}, ${V.trans}, ${V.drive}`,
      `Tires ${V.tire} (stock ${V.stockTire}), ${V.use} use, odometer ${Math.round(S.odo).toLocaleString()} mi`,
      `Drive: ${new Date(s.start).toLocaleString()}, ${f(s.minutes,0)} min, ${f(s.miles,1)} mi, ${f(s.mpg,1)} mpg (estimated)`,
      `Coolant max ${f(s.coolantMax,0,"°F")}, trans max ${f(s.transMax,0,"°F")}, converter max ${f(s.tconvMax,0,"°F")}, intake air max ${f(s.iatMax,0,"°F")}`,
      `Battery avg ${f(s.voltsAvg,1,"V")}, min ${f(s.voltsMin,1,"V")} while running`,
      `Knock you tagged by ear: ${s.heard||0}`,
      `Knock watch events: ${s.knock}, lowest timing when warm above 1100 rpm: ${f(s.timingMin,1,"°")}`,
      `Fuel trims (total = short + long, warm engine only):`,
      `  ${tr(s.idle,"Idle in park")}`, `  ${tr(s.rev,"2500 rpm in park")}`, `  ${tr(s.cruise,"Cruise 35+ mph")}`,
      `Trouble codes: ${s.dtcs.length ? s.dtcs.join(", ") : "none"}`,
      `Engine calibration ID: ${s.calIds.length ? s.calIds.join(", ") : "not read"}`,
      `Smog pre-check: ${({pass:"likely pass",risk:"likely pass, with risks",fail:"would fail"})[s.smog] || "not checked"}`,
    ].join("\n");
  },
  csv(s){
    const esc = v => (""+v).includes(",") ? `"${v}"` : v;
    return [REC_COLS.map(c=>c[1]).join(","), ...s.rows.map(r => REC_COLS.map(([k])=>esc(r[k]??"")).join(","))].join("\n");
  },
  fileBase(s){ const d = new Date(s.start); return `tacodash-drive-${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}-${String(d.getHours()).padStart(2,"0")}${String(d.getMinutes()).padStart(2,"0")}`; },
  async share(){
    const s = this.last; if(!s) return;
    const text = this.summaryText(s), base = this.fileBase(s);
    const files = [new File([this.csv(s)], base+".csv", {type:"text/csv"}), new File([text], base+"-summary.txt", {type:"text/plain"})];
    try{
      if(navigator.canShare && navigator.canShare({files})){ await navigator.share({files, title:"TacoDash drive", text}); return; }
      if(navigator.share){ await navigator.share({title:"TacoDash drive", text}); this.download(files[0]); return; }
    }catch(e){ if(e.name==="AbortError") return; log("Share failed: "+e.message); }
    files.forEach(f => this.download(f));
    App.alert("Saved", "Your browser couldn't open the share sheet, so the files were downloaded instead. Attach them in the Claude app with the + button.");
  },
  download(file){ const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); },
  async copy(){
    try{ await navigator.clipboard.writeText(this.summaryText(this.last)); App.alert("Copied", "Summary copied. Paste it into the Claude app."); }
    catch(e){ App.alert("Couldn't copy", "Use Share instead."); }
  },
  remove(){ this.last = null; store.set("lastRec", null); this.renderBox(); },
  summaryHtml(s){
    const f = (v, nd=0, u="") => v==null ? "n/a" : v.toFixed(nd)+u;
    const tr = c => c.n < 5 ? "not enough data" : `B1 ${f(c.b1,1,"%")} · B2 ${f(c.b2,1,"%")}`;
    return `<div class="sumgrid">
      <span>Duration</span><b>${f(s.minutes,0)} min · ${f(s.miles,1)} mi</b>
      <span>MPG (estimated)</span><b>${f(s.mpg,1)}</b>
      <span>Coolant max</span><b>${f(s.coolantMax,0,"°F")}</b>
      <span>Trans fluid max</span><b>${f(s.transMax,0,"°F")}</b>
      <span>Battery min</span><b>${f(s.voltsMin,1,"V")}</b>
      <span>Knock events</span><b>${s.knock}</b>
      <span>Knock heard (tagged)</span><b>${s.heard||0}</b>
      <span>Trims at idle</span><b>${tr(s.idle)}</b>
      <span>Trims at 2500 rpm</span><b>${tr(s.rev)}</b>
      <span>Trims at cruise</span><b>${tr(s.cruise)}</b>
    </div>`;
  },
  showSummary(){
    const s = this.last;
    $("modalCard").innerHTML = `<h3 style="margin:0">Drive saved</h3>${this.summaryHtml(s)}
      <p class="muted">Share sends a spreadsheet of every reading plus this summary. Pick Claude in the share sheet, or save to Files and attach it in the Claude app.</p>
      <div class="row"><button id="mShare">Share</button><button class="ghost" id="mCopy">Copy summary</button><button class="ghost" id="mClose">Close</button></div>`;
    $("modal").classList.add("show");
    $("mShare").onclick = () => this.share(); $("mCopy").onclick = () => this.copy(); $("mClose").onclick = () => App.closeModal();
  },
  renderBox(){
    const s = this.last, el = $("recBox"); if(!el) return;
    el.innerHTML = s ? `<b style="color:var(--text)">${new Date(s.start).toLocaleString([], {dateStyle:"medium", timeStyle:"short"})}</b>${this.summaryHtml(s)}
      <div class="row"><button onclick="Rec.share()">Share</button><button class="ghost" onclick="Rec.copy()">Copy summary</button><button class="ghost" onclick="Rec.remove()">Delete</button></div>`
      : "No recordings yet. Tap Record at the top before a drive.";
  },
};

/* =====================================================================
   Trip upload: sends each finished drive to a Google Apps Script,
   which saves it in Google Drive under TacoDash/trips
   ===================================================================== */
const Sync = {
  cfg(){ return store.get("sync", {url:"", key:""}); },
  saveCfg(){ store.set("sync", {url:$("syncUrl").value.trim(), key:$("syncKey").value.trim()}); this.status(); this.flush(); },
  queue(){ return store.get("syncQueue", []); },
  setQueue(q){ store.set("syncQueue", q.slice(-10)); },   // keep at most 10 waiting trips
  payload(s){
    const {rows, ...meta} = s;
    meta.odoEnd = Math.round(S.odo); meta.vehicle = S.vehicle.year+" "+S.vehicle.model;
    // Service schedule travels with each trip so the upload script can keep service_status.csv current
    meta.services = S.services.map(x => ({name:x.name, miles:effMiles(x), months:x.months, lastMiles:x.lastMiles, lastDate:x.lastDate}));
    return {filename: Rec.fileBase(s), csv: Rec.csv(s), summary: Rec.summaryText(s), meta};
  },
  send(s){
    if(!s || s.demo) return;   // demo drives never upload
    const p = this.payload(s), q = this.queue().filter(x => x.filename !== p.filename);
    q.push(p); this.setQueue(q); this.flush();
  },
  async post(body){
    const c = this.cfg();
    const r = await fetch(c.url, {method:"POST", headers:{"Content-Type":"text/plain;charset=utf-8"}, body: JSON.stringify({key:c.key, ...body})});
    const j = await r.json();
    if(!j.ok) throw new Error(j.error || "upload refused");
    return j;
  },
  busy:false,
  async flush(manual=false){
    const c = this.cfg();
    if(!c.url || !c.key){ this.status(); if(manual) App.alert("Not set up", "Paste your upload address and key first."); return; }
    if(this.busy) return; this.busy = true;
    let q, sent = 0;
    while((q = this.queue()).length){
      try{ await this.post(q[0]); log("Trip uploaded: "+q[0].filename); this.setQueue(this.queue().filter(x => x.filename !== q[0].filename)); sent++; }
      catch(e){ log("Upload waiting (will retry): "+e.message); break; }
    }
    this.busy = false;
    if(sent) store.set("syncLast", new Date().toISOString());
    this.status();
    if(manual) App.alert(q.length ? "Some trips still waiting" : "All sent", q.length ? `${q.length} trip(s) couldn't upload yet. TacoDash will retry when you're online.` : "Every trip is in your Google Drive.");
  },
  async test(){
    const c = this.cfg();
    if(!c.url || !c.key){ App.alert("Not set up", "Paste your upload address and key first."); return; }
    if(this.testing) return;
    const btn = [...document.querySelectorAll("button")].find(b => b.textContent.trim()==="Test upload");
    this.testing = true; if(btn){ btn.disabled = true; btn.textContent = "Testing..."; }
    try{ await this.post({filename:"tacodash-test", csv:"", summary:"", meta:{test:true}}); App.alert("It works", "TacoDash can reach your Google Drive. The test updates one file, TacoDash/upload-test.txt."); }
    catch(e){ App.alert("Upload failed", e.message+". Check the address and key, and that the script is deployed with access set to Anyone."); }
    finally{ this.testing = false; if(btn){ btn.disabled = false; btn.textContent = "Test upload"; } }
  },
  toggleAuto(){ S.autoRec = S.autoRec === false; save(); this.status(); },
  status(){
    const c = this.cfg(), q = this.queue().length, last = store.get("syncLast", null);
    if($("syncUrl") && document.activeElement !== $("syncUrl")) $("syncUrl").value = c.url;
    if($("syncKey") && document.activeElement !== $("syncKey")) $("syncKey").value = c.key;
    if($("btnAutoRec")) $("btnAutoRec").textContent = "Auto record trips: " + (S.autoRec === false ? "off" : "on");
    if($("syncStatus")) $("syncStatus").textContent = !c.url ? "Not set up yet. Trips still save on this phone."
      : (q ? `${q} trip(s) waiting to upload. ` : "Nothing waiting. ") + (last ? "Last upload "+new Date(last).toLocaleString([], {dateStyle:"medium", timeStyle:"short"})+"." : "No uploads yet.");
  },
  init(){
    this.status();
    this.flush();
    window.addEventListener("online", () => this.flush());
    document.addEventListener("visibilitychange", () => { if(document.visibilityState==="visible") this.flush(); });
  },
};
