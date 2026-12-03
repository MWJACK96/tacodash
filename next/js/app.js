"use strict";
/* =====================================================================
   App controller: connect, polling loop, buttons, settings
   The conductor. Calls the other files in the right order.
   ===================================================================== */

/* =====================================================================
   App controller
   ===================================================================== */
const App = {
  mode: "off", elm: null, wake: null, demoT: 0, timer: null,

  init(){
    document.querySelectorAll("nav button").forEach(b => b.onclick = () => {
      document.querySelectorAll("nav button").forEach(x=>x.classList.toggle("active", x===b));
      document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active", p.id==="p-"+b.dataset.p));
    });
    document.body.classList.toggle("day", S.theme==="day");
    $("btnTheme").textContent = S.theme==="day" ? "Night mode" : "Day mode";
    $("btnGps").textContent = "GPS backup: " + (S.gps?"on":"off");
    if(S.gps) startGps();
    $("bleHelp").textContent = (navigator.bluetooth || navigator.webble)
      ? "Turn the key to ON, then tap Connect and pick IOS-Vlink (your Vgate). Adapter not listed? Tap Show all devices."
      : "This browser can't use Bluetooth. On iPhone or iPad, open this page in the free Bluefy browser, or turn on the WebBLE Safari extension. On Android, use Chrome. Demo mode works anywhere.";
    $("modal").onclick = e => { if(e.target.id==="modal") this.closeModal(); };
    setInterval(render, 1000); render();
    document.addEventListener("visibilitychange", () => { if(document.visibilityState==="visible" && this.wakeOn) this.requestWake(); });
    if(new URLSearchParams(location.search).has("demo")) this.toggleDemo();
  },

  setConn(text, cls){ $("connText").textContent = text; $("connDot").className = "dot "+(cls||""); },

  async connect(showAll){
    if(this.mode==="demo") this.toggleDemo();
    try{
      this.setConn("Connecting…");
      this.elm = new Elm();
      const name = await this.elm.connect(showAll === true);
      this.mode = "obd"; this.setConn(name, "on"); log("Connected to "+name);
      await this.readVin();
      this.trans = await detectTrans(this.elm);
      if(Rec.on && Rec.dropTimer){ clearTimeout(Rec.dropTimer); Rec.dropTimer = null; log("Adapter back, trip continues"); }
      else if(S.autoRec !== false && !Rec.on) Rec.start(true);
      this.loop();
    }catch(e){
      const msg = errText(e), where = this.elm && this.elm.step ? " while "+this.elm.step : "";
      this.setConn("Not connected", "err"); log("Connect failed"+where+": "+msg);
      if(!(e && e.name === "NotFoundError")) this.alert("Couldn't connect", `${msg}${where ? "<br><br>Failed"+where+"." : ""}<br><br>On the Setup tab, tap <b>Copy log</b> and send it to Claude.`);
    }
  },
  disconnect(){ if(this.elm) this.elm.disconnect(); this.onDisconnected(); },
  async readVin(){
    const d = dataAfter(toBytes(await this.elm.cmd("0902", 5000)), 0x49, 0x02);
    if(!d) return;
    const vin = d.filter(b=>b>=48&&b<=90).map(b=>String.fromCharCode(b)).join("").slice(-17);
    if(vin.length !== 17) return;
    S.vehicle.vinRead = vin;
    if(!S.vehicle.vin) S.vehicle.vin = vin;
    log("VIN read from truck: "+vin + (S.vehicle.vin!==vin ? " (different from the one you entered)" : ""));
    save(); render();
  },
  onDisconnected(){
    if(this.mode==="obd"){ this.mode="off"; this.setConn("Not connected"); log("Adapter disconnected"); save();
      if(Rec.on && Rec.auto && !Rec.dropTimer) Rec.dropTimer = setTimeout(() => { Rec.dropTimer = null; if(Rec.on && App.mode!=="obd") Rec.stop({auto:true, reason:"adapter off"}); }, 60000);
    }
  },

  async loop(){
    let n = 0;
    while(this.mode==="obd" && this.elm && this.elm.ready){
      if(Dyno.state === "armed" || Dyno.state === "pull"){
        for(const c of ["010D","010C","0111"]) await readPid(this.elm, c);
        Dyno.add({t: performance.now()/1000, mph: L.mph, rpm: L.rpm, tps: L.tps, maf: L.maf});
        continue;
      }
      try{
        for(const c of FAST) await readPid(this.elm, c);
        if(n % 2 === 0) await readVolts(this.elm);
        if(n % 3 === 0 && this.trans) await readTrans(this.elm, this.trans);
        if(n % 5 === 0){ for(const c of SLOW) await readPid(this.elm, c); updateMilesFromDist(); }
        if(n % 60 === 0) await readHealth(this.elm);
        if(n % 30 === 0) save();
        this.knockCheck(); fuelTick(); powerTick();
      }catch(e){ log("Read error: "+e.message); }
      n++;
      await new Promise(r=>setTimeout(r, 150));
    }
  },

  knockCheck(){
    const warm = (L.coolant||0) > 170, light = (L.load||0) > 15 && (L.load||0) < 75, rpm = (L.rpm||0) > 1100;
    if(warm && light && rpm && L.timing!=null && L.timing < 0){ if(knockArmed){ knockEvents++; knockArmed=false; log(`Knock watch: timing ${L.timing.toFixed(1)}° at ${L.load.toFixed(0)}% load`); Knock.snap(); } }
    else if((L.timing||0) > 5) knockArmed = true;
  },

  toggleDemo(){
    if(this.mode==="demo"){
      clearInterval(this.timer); this.mode="off"; this.setConn("Not connected"); $("btnDemo").textContent="Start demo";
      for(const k in L) delete L[k];
      return;
    }
    if(this.mode==="obd") this.disconnect();
    this.mode="demo"; this.setConn("Demo data", "demo"); $("btnDemo").textContent="Stop demo";
    if(S.odo===0){ // sample history so the service page looks real
      S.odo = 142350;
      const ago = {oil:4450,rotate:4450,grease:5600,cabin:11800,airfilt:22350,brakefl:30350,diffs:27350,atf:52350,coolant:42350,plugs:22350};
      const today = new Date();
      S.services.forEach(s=>{ if(ago[s.key]!=null){ s.lastMiles = S.odo-ago[s.key]; s.lastDate = localDate(new Date(today - ago[s.key]/1000*30*864e5)); }});
    }
    this.timer = setInterval(()=>{ demoTick(++this.demoT); this.knockCheck(); }, 1000);
    demoTick(0);
  },

  async refreshHealth(){
    if(this.mode==="obd") await readHealth(this.elm);
    render();
  },

  async copyLog(){
    const text = "TacoDash log ("+navigator.userAgent+")\n"+logLines.join("\n");
    try{ await navigator.clipboard.writeText(text); this.alert("Copied", "Log copied. Paste it into Claude."); }
    catch(e){ const r = document.createRange(); r.selectNodeContents($("log")); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
      this.alert("Select and copy", "Your browser blocked auto copy. The log is selected; long press it and choose Copy."); }
  },
  async sendRaw(){
    const c = $("rawCmd").value.trim().toUpperCase();
    if(!c) return;
    if(!/^(AT[A-Z0-9 ]+|0[1-9][0-9A-F]*|21[0-9A-F]{2}|22[0-9A-F]{4})$/.test(c)){
      log("Blocked: console only allows read requests (AT…, 01 to 09, 21xx, 22xxxx)"); return;
    }
    if(this.mode!=="obd"){ log("Connect the adapter first"); return; }
    log("> "+c); log((await this.elm.cmd(c, 4000)).replace(/[\r\n]+/g," | "));
  },

  // ----- Service -----
  done(key){
    const s = S.services.find(x=>x.key===key);
    this.form(`Log ${s.name}`, [
      {id:"m", label:"Mileage", type:"number", value:Math.round(S.odo)},
      {id:"d", label:"Date", type:"date", value:localDate()},
    ], v => { s.lastMiles = +v.m; s.lastDate = v.d; save(); render(); });
  },
  editService(key){
    const s = S.services.find(x=>x.key===key);
    this.form(`Edit ${s.name}`, [
      {id:"n", label:"Name", value:s.name},
      {id:"mi", label:"Interval (miles)", type:"number", value:s.miles},
      {id:"mo", label:"Interval (months, blank for none)", type:"number", value:s.months??""},
      {id:"lm", label:"Last done at (miles)", type:"number", value:s.lastMiles??""},
      {id:"ld", label:"Last done on", type:"date", value:s.lastDate??""},
    ], v => {
      s.name=v.n; s.miles=+v.mi||s.miles; s.months=v.mo?+v.mo:null;
      s.lastMiles = v.lm===""?null:+v.lm; s.lastDate = v.ld||null; save(); render();
    }, () => { S.services = S.services.filter(x=>x.key!==key); save(); render(); });
  },
  addService(){
    this.form("New service item", [
      {id:"n", label:"Name", value:""}, {id:"mi", label:"Interval (miles)", type:"number", value:10000},
      {id:"mo", label:"Interval (months, optional)", type:"number", value:""},
    ], v => { if(!v.n) return; S.services.push({key:"c"+Date.now(), name:v.n, miles:+v.mi, months:v.mo?+v.mo:null, lastMiles:null, lastDate:null}); save(); render(); });
  },
  logFill(){
    const F = S.fuel;
    this.form("Log fill up", [
      {id:"g", label:"Gallons pumped (fill to the click)", type:"number", value:""},
      {id:"d", label:"Date", type:"date", value:localDate()},
    ], v => {
      const gal = parseFloat(v.g); if(!(gal > 0)) return;
      const mi = F.fillOdo!=null ? S.odo - F.fillOdo : F.fillMi;
      if(F.fillOdo!=null || F.fillMi > 20){
        if(F.fillGal > 2){ const ratio = Math.min(1.3, Math.max(0.7, gal / F.fillGal)); F.cal = +(F.cal * (0.5 + 0.5*ratio)).toFixed(4); }
        F.fills.push({date:v.d, gal:+gal.toFixed(3), mi:+mi.toFixed(1), mpg:+(mi/gal).toFixed(1)});
      }
      F.fillGal = 0; F.fillMi = 0; F.fillOdo = S.odo; save(); render();
    });
  },
  calibrateVolts(){
    const raw = App.mode==="obd" && L.voltsRaw!=null ? L.voltsRaw : null;
    this.form("Battery voltage calibration", [
      {id:"t", label: raw!=null ? `Real tester or meter reading right now (adapter reads ${raw.toFixed(2)} V)` : "Real tester reading (connect the adapter first to use this)", type:"number", value:""},
      {id:"o", label:"Or set the offset directly, in volts (added to every reading)", type:"number", value:S.voltsCal.offset},
    ], v => {
      const t = parseFloat(v.t), o = parseFloat(v.o);
      let off, how;
      if(raw!=null && t > 8 && t < 17){ off = t - raw; how = `Matched to ${t.toFixed(2)} V tester reading`; }
      else if(isFinite(o)){ off = o; how = "Set by hand"; }
      else return;
      if(Math.abs(off) > 2){ this.alert("Offset not changed", "That is more than a 2 V difference. Double check the reading and try again."); return; }
      S.voltsCal.offset = +off.toFixed(2); S.voltsCal.how = how; S.voltsCal.at = new Date().toISOString();
      if(L.voltsRaw!=null) L.volts = +(L.voltsRaw + S.voltsCal.offset).toFixed(2);
      log(`Battery calibration: ${S.voltsCal.offset>=0?"+":""}${S.voltsCal.offset.toFixed(2)} V (${S.voltsCal.how})`);
      save(); this.renderVoltsCal(); render();
    });
  },
  renderVoltsCal(){
    const el = $("voltsCalText"); if(!el) return;
    const o = S.voltsCal.offset || 0;
    el.textContent = o ? `Current offset: ${o>0?"+":""}${o.toFixed(2)} V. ${S.voltsCal.how||""}${S.voltsCal.at?", "+new Date(S.voltsCal.at).toLocaleDateString():""}.` : "No offset set. The Battery tile shows the adapter's raw reading.";
  },
  resetTrip(){ S.fuel.tripGal = 0; S.fuel.tripMi = 0; save(); render(); },
  promptOdo(){
    this.form("Set odometer", [{id:"o", label:"Miles on your dash", type:"number", value:Math.round(S.odo)}],
      v => { S.odo = +v.o; S.odoSetAt = new Date().toISOString(); save(); render(); });
  },

  // ----- Settings -----
  toggleTheme(){ S.theme = S.theme==="day"?"night":"day"; save(); document.body.classList.toggle("day", S.theme==="day"); $("btnTheme").textContent = S.theme==="day"?"Night mode":"Day mode"; },
  async toggleWake(){
    this.wakeOn = !this.wakeOn;
    if(this.wakeOn) await this.requestWake(); else { try{ this.wake && await this.wake.release(); }catch(e){} this.wake=null; }
    $("btnWake").textContent = "Keep screen on: " + (this.wakeOn?"on":"off");
  },
  async requestWake(){ try{ this.wake = await navigator.wakeLock.request("screen"); }catch(e){ log("Keep awake not supported here; use the tablet's display settings instead"); } },
  toggleGps(){ S.gps = !S.gps; save(); S.gps ? startGps() : stopGps(); $("btnGps").textContent = "GPS backup: "+(S.gps?"on":"off"); },
  exportData(){
    const blob = new Blob([JSON.stringify(S,null,2)], {type:"application/json"});
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "tacodash-backup.json"; a.click();
  },
  importData(){
    // iOS (Safari, Bluefy, home screen apps) can drop the change event on a file input that
    // isn't in the page, and can grey out .json files, so keep the input attached and accept any file.
    const i = document.createElement("input"); i.type="file"; i.style.display="none";
    document.body.appendChild(i);
    i.onchange = async () => {
      try{
        const f = i.files && i.files[0]; if(!f) return;
        const data = JSON.parse(await f.text());
        if(!data || !Array.isArray(data.services)) throw new Error("no services");
        S = data; save(); render();
        this.alert("Imported", `Your data was restored. Odometer ${Math.round(S.odo||0).toLocaleString()} mi, ${S.services.length} service items.`);
      }catch(e){ this.alert("Import failed", "That file isn't a TacoDash backup."); }
      finally{ i.remove(); }
    };
    i.click();
  },
  resetAll(){
    this.form("Reset everything?", [{id:"x", label:"Type RESET to erase mileage and service history", value:""}],
      v => { if(v.x==="RESET"){ try{ localStorage.removeItem("tacodash.state"); }catch(e){} location.reload(); } });
  },

  // ----- Modal helpers (no browser dialogs) -----
  form(title, fields, onSave, onDelete){
    $("modalCard").innerHTML = `<h3 style="margin:0 0 12px">${title}</h3>` +
      fields.map(f=>`<label class="muted">${f.label}</label><input id="f_${f.id}" type="${f.type||"text"}" value="${f.value??""}" style="margin:4px 0 12px">`).join("") +
      `<div class="row"><button id="mSave">Save</button><button class="ghost" id="mCancel">Cancel</button>${onDelete?`<button class="danger" id="mDel" style="margin-left:auto">Delete</button>`:""}</div>`;
    $("modal").classList.add("show");
    $("mCancel").onclick = () => this.closeModal();
    $("mSave").onclick = () => { const v={}; fields.forEach(f=>v[f.id]=$("f_"+f.id).value); this.closeModal(); onSave(v); };
    if(onDelete) $("mDel").onclick = () => { this.closeModal(); onDelete(); };
  },
  alert(title, msg){
    $("modalCard").innerHTML = `<h3 style="margin:0 0 8px">${title}</h3><p class="muted">${msg}</p><div class="row"><button id="mOk">OK</button></div>`;
    $("modal").classList.add("show"); $("mOk").onclick = () => this.closeModal();
  },
  closeModal(){ $("modal").classList.remove("show"); },
};
