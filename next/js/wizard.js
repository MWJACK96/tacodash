"use strict";
/* =====================================================================
   Get Started: the first run setup screens
   
   ===================================================================== */

/* =====================================================================
   Get Started
   ===================================================================== */
const Wizard = {
  step: 0, d: null,
  STEPS: ["truck","miles","tires","use","history","connect"],
  open(step=0){
    const oil = S.services.find(s=>s.key==="oil"), rot = S.services.find(s=>s.key==="rotate");
    this.d = {...S.vehicle, odo: S.odo ? Math.round(S.odo) : "",
      oilMi: oil?.lastMiles ?? "", oilDate: oil?.lastDate ?? "", rotMi: rot?.lastMiles ?? ""};
    this.step = step; $("wizard").classList.add("show"); this.render();
  },
  grab(){ document.querySelectorAll("#wizard [data-k]").forEach(el => this.d[el.dataset.k] = el.value); },
  pick(k, v){ this.grab(); this.d[k] = v; this.render(); },
  next(){
    this.grab();
    if(this.STEPS[this.step]==="miles" && !(+this.d.odo > 0)){ $("wErr").textContent = "Enter the miles shown on your dash."; return; }
    if(this.step < this.STEPS.length-1){ this.step++; this.render(); } else this.finish();
  },
  back(){ this.grab(); if(this.step>0){ this.step--; this.render(); } },
  finish(action){
    this.grab();
    const d = this.d;
    for(const k of ["name","year","model","engine","trans","drive","vin","stockTire","tire","use"]) S.vehicle[k] = (d[k]??"").toString().trim();
    S.vehicle.vin = S.vehicle.vin.toUpperCase();
    S.vehicle.tank = +d.tank || 21.1;
    if(+d.odo > 0){ S.odo = +d.odo; S.odoSetAt = new Date().toISOString(); }
    const oil = S.services.find(s=>s.key==="oil"), rot = S.services.find(s=>s.key==="rotate");
    if(oil && d.oilMi!==""){ oil.lastMiles = +d.oilMi; oil.lastDate = d.oilDate || localDate(); }
    if(rot && d.rotMi!==""){ rot.lastMiles = +d.rotMi; rot.lastDate = rot.lastDate || d.oilDate || localDate(); }
    S.vehicle.setup = true; save();
    $("wizard").classList.remove("show"); render();
    if(action==="connect") App.connect();
    if(action==="demo") App.toggleDemo();
  },
  inp(k, label, type="text", ph="", extra=""){ return `<div><label>${label}</label><input data-k="${k}" type="${type}" placeholder="${ph}" value="${this.d[k]??""}" ${extra}></div>`; },
  render(){
    const d = this.d, key = this.STEPS[this.step];
    let h = "";
    if(key==="truck") h = `<h1>Your truck</h1><p class="muted">TacoDash is tuned for this truck. Fix anything that's off.</p>
      ${this.inp("name","Nickname (optional)","text","e.g. The Taco")}
      <div class="two">${this.inp("year","Year")}${this.inp("drive","Drive")}</div>
      ${this.inp("model","Make and model")}${this.inp("engine","Engine")}${this.inp("trans","Transmission")}
      ${this.inp("vin","VIN (optional)","text","Read automatically when you connect",'autocapitalize="characters" maxlength="17"')}`;
    if(key==="miles") h = `<h1>Mileage</h1><p class="muted">Your truck doesn't share its odometer over OBD, so enter what the dash shows. The app counts up from here.</p>
      ${this.inp("odo","Odometer (miles)","number","e.g. 142350",'inputmode="numeric"')}<p class="badc" id="wErr"></p>`;
    if(key==="tires"){
      const a = tireDia(d.stockTire), b = tireDia(d.tire), f = a&&b ? b/a : 1;
      h = `<h1>Tires</h1><p class="muted">Bigger or smaller tires make the truck under or over report speed and miles. The stock size is on the sticker in the driver's door jamb.</p>
      ${this.inp("stockTire","Stock size (door sticker)","text","265/70R16")}${this.inp("tire","Size on the truck now","text","265/70R16 or 33x12.50R17")}
      <p class="muted" style="margin-top:14px">${a&&b ? (Math.abs(f-1)<0.005 ? "Stock size. No correction needed." : `Your tires are ${((f-1)*100).toFixed(1)}% ${f>1?"taller":"shorter"}. When the dash shows 60 mph you're really going ${(60*f).toFixed(1)}. The app will correct speed, miles and MPG.`) : "Enter both sizes like 265/70R16 or 33x12.50R17."}</p>
      <button class="ghost" onclick="Wizard.pick('tire', document.querySelector('[data-k=tire]').value)">Check correction</button>`;
    }
    if(key==="use") h = `<h1>How you use it</h1><p class="muted">Toyota recommends shorter intervals for hard use.</p>
      <button class="choice ${d.use!=="severe"?"on":""}" onclick="Wizard.pick('use','normal')">Normal<small>Commuting and highway driving</small></button>
      <button class="choice ${d.use==="severe"?"on":""}" onclick="Wizard.pick('use','severe')">Towing, off road, or dusty roads<small>Halves the intervals for air filters, diffs, trans fluid and driveshaft grease</small></button>
      ${this.inp("tank","Fuel tank size (gallons)","number","21.1",'inputmode="decimal"')}<p class="muted">Used for driving range. 21.1 gallons is stock for your truck.</p>`;
    if(key==="history") h = `<h1>Last services</h1><p class="muted">Get the most important two now. You can add the rest on the Service page any time. A receipt or the sticker on your windshield helps.</p>
      <div class="two">${this.inp("oilMi","Last oil change (miles)","number","",'inputmode="numeric"')}${this.inp("oilDate","Date","date")}</div>
      ${this.inp("rotMi","Last tire rotation (miles)","number","",'inputmode="numeric"')}`;
    if(key==="connect") h = `<h1>Connect</h1><p class="muted">Plug the adapter into the port under the dash, left of the steering column. Turn the key to ON, then connect.</p>
      <button class="choice" onclick="Wizard.finish('connect')">Connect my adapter<small>Pick it from the Bluetooth list</small></button>
      <button class="choice" onclick="Wizard.finish('demo')">Try demo mode<small>See how it works with sample data</small></button>
      <button class="choice" onclick="Wizard.finish()">Finish for now<small>Connect later from the Setup tab</small></button>`;
    const last = this.step === this.STEPS.length-1;
    $("wizard").innerHTML = `<div class="body"><div class="steps">${this.STEPS.map((_,i)=>`<i class="${i<=this.step?"on":""}"></i>`).join("")}</div>${h}</div>
      <div class="foot">${this.step>0?`<button class="ghost" onclick="Wizard.back()">Back</button>`:""}${last?"":`<button onclick="Wizard.next()">Next</button>`}</div>`;
  },
};
