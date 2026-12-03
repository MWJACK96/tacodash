"use strict";
/* =====================================================================
   Calculations: horsepower, dyno, fuel economy, mileage
   Math on top of the live data.
   ===================================================================== */

/* =====================================================================
   Power estimates. Factory 1GR-FE (2014 Tacoma) curve is approximate,
   anchored to Toyota's ratings: 266 lb-ft at 4,000 rpm, 236 hp at 5,200 rpm.
   ===================================================================== */
const TQ_CURVE = [[1000,205],[1500,225],[2000,240],[2500,250],[3000,257],[3500,262],[4000,266],[4500,262],[5000,248],[5200,238.4],[5500,222],[6000,195]];
function ratedTq(rpm){
  const c = TQ_CURVE;
  if(rpm <= c[0][0]) return c[0][1]*rpm/c[0][0];
  for(let i=1;i<c.length;i++) if(rpm <= c[i][0]){ const [r0,t0]=c[i-1],[r1,t1]=c[i]; return t0+(t1-t0)*(rpm-r0)/(r1-r0); }
  return c[c.length-1][1];
}
const ratedHp = rpm => ratedTq(rpm)*rpm/5252;
const MAF_HP = 1.28;  // rule of thumb: about 1.28 crank hp per g/s of airflow at full throttle (gasoline, NA)
let peakHp = 0;
function powerTick(){
  if(L.rpm==null || L.load==null || L.rpm < 500){ L.tq = null; L.hp = null; return; }
  L.tq = Math.max(0, L.load/100 * ratedTq(L.rpm));
  L.hp = L.tq * L.rpm / 5252;
  L.hpMaf = L.maf!=null ? L.maf * MAF_HP : null;
  if((L.tps||0) > 80 && L.hpMaf!=null) peakHp = Math.max(peakHp, Math.min(L.hp, L.hpMaf*1.05));
  else if(L.hp > peakHp && (L.tps||0) > 80) peakHp = L.hp;
}

/* =====================================================================
   Dyno: full throttle pull -> wheel hp from acceleration
   P = (m*k*a + Crr*m*g + 0.5*rho*CdA*v^2) * v
   ===================================================================== */
const DYNO = {k:1.08, crr:0.015, cda:1.30, loss:0.18, g:9.81};   // rotating mass factor, rolling resistance, drag area m², 4x4 auto drivetrain loss
const Dyno = {
  state:"idle", samples:[], t0:0, rho:1.2,
  open(){
    if(App.mode === "off"){ App.alert("Connect first", "Connect your adapter (or start demo mode) before a dyno run."); return; }
    const w = +$("dynoWeight").value; if(w > 2500 && w < 8000){ S.vehicle.weight = w; save(); }
    $("modalCard").innerHTML = `<h3 style="margin:0 0 8px">Dyno run</h3>
      <ol class="muted" style="padding-left:18px;line-height:1.5;margin:0 0 12px">
        <li>Warm engine. Flat, straight, empty road where this is legal and safe.</li>
        <li>If your shifter has 2 or 3, use it to hold one gear. In D the app keeps the pull up to the first upshift.</li>
        <li>Roll at about 15 to 20 mph, tap Arm, then floor it.</li>
        <li>Let off when you reach a safe speed. The run ends on its own.</li></ol>
      <div id="dynoStatus" class="banner ok" style="justify-content:center">Ready</div>
      <div class="row"><button id="dArm">Arm</button><button class="ghost" id="dCancel">Cancel</button></div>`;
    $("modal").classList.add("show");
    $("dArm").onclick = () => this.arm(); $("dCancel").onclick = () => { this.state="idle"; App.closeModal(); };
  },
  status(t, bad){ const el = $("dynoStatus"); if(el){ el.textContent = t; el.className = "banner "+(bad?"bad":"ok"); } },
  arm(){
    this.samples = []; this.state = "armed"; this.t0 = performance.now();
    const kpa = L.baro!=null ? L.baro*3.386 : 101.3, tK = L.iat!=null ? (L.iat-32)*5/9+273.15 : 293;
    this.rho = kpa*1000/(287.05*tK);
    this.status("Armed. Floor it when ready.");
    $("dArm").disabled = true;
    if(App.mode === "demo") this.simulate();
  },
  add(sm){
    if(this.state === "armed" && sm.tps >= 80){ this.state = "pull"; this.status("Recording pull…"); }
    if(this.state !== "pull") return;
    this.samples.push(sm);
    const n = this.samples.length, maxRpm = Math.max(...this.samples.map(x=>x.rpm));
    const ended = sm.tps < 60 || sm.rpm < maxRpm - 300 || (sm.t - this.samples[0].t) > 25;
    if(ended && n > 3) this.finish();
  },
  finish(){
    this.state = "idle";
    const r = this.compute(this.samples, S.vehicle.weight);
    if(!r){ this.status("Not enough clean data. Try a longer pull starting lower in the rev range.", true); $("dArm").disabled=false; return; }
    r.at = new Date().toISOString(); r.demo = App.mode==="demo"; r.weight = S.vehicle.weight;
    S.dyno.unshift(r); S.dyno = S.dyno.slice(0,5); save();
    this.showResult(r); this.renderLast();
  },
  // Local linear regression for smoothed value and slope
  fit(ts, ys, i, half){
    let n=0,sx=0,sy=0,sxx=0,sxy=0;
    for(let j=0;j<ts.length;j++){ if(Math.abs(ts[j]-ts[i])<=half){ n++; sx+=ts[j]; sy+=ys[j]; sxx+=ts[j]*ts[j]; sxy+=ts[j]*ys[j]; } }
    const den = n*sxx-sx*sx; if(n<3||den===0) return null;
    const b = (n*sxy-sx*sy)/den, a = (sy-b*sx)/n;
    return {v:a+b*ts[i], slope:b};
  },
  compute(samples, weightLb){
    // keep from first full-throttle sample to the end (finish() already trimmed at upshift / lift)
    let seg = samples.filter(x => x.mph!=null && x.rpm!=null);
    if(seg.length) { const maxR = Math.max(...seg.map(x=>x.rpm)); const iMax = seg.findIndex(x=>x.rpm===maxR); seg = seg.slice(0, iMax+1); }
    if(seg.length < 8) return null;
    const ts = seg.map(x=>x.t), dur = ts[ts.length-1]-ts[0];
    const rpmSpan = seg[seg.length-1].rpm - seg[0].rpm;
    if(dur < 2 || rpmSpan < 800) return null;
    const m = weightLb*0.4536, vs = seg.map(x=>x.mph*0.44704), rs = seg.map(x=>x.rpm);
    const pts = [];
    for(let i=0;i<seg.length;i++){
      const fv = this.fit(ts, vs, i, 1.2), fr = this.fit(ts, rs, i, 0.6);
      if(!fv || !fr || fv.v < 2) continue;
      const v = fv.v, a = fv.slope;
      const P = (m*DYNO.k*a + DYNO.crr*m*DYNO.g + 0.5*this.rho*DYNO.cda*v*v) * v;
      const whp = P/745.7;
      if(whp > 0) pts.push({rpm:fr.v, whp, hp: whp/(1-DYNO.loss)});
    }
    if(pts.length < 5) return null;
    // bin by 250 rpm
    const bins = {};
    for(const p of pts){ const b = Math.round(p.rpm/250)*250; (bins[b] ||= []).push(p); }
    const curve = Object.keys(bins).map(Number).sort((a,b)=>a-b).map(b => {
      const arr = bins[b], whp = arr.reduce((s,p)=>s+p.whp,0)/arr.length, hp = whp/(1-DYNO.loss);
      return {rpm:b, whp:+whp.toFixed(1), hp:+hp.toFixed(1), tq:+(hp*5252/b).toFixed(1)};
    }).filter(c => c.rpm >= 1000);
    if(curve.length < 3) return null;
    // 3 point smoothing so one noisy bin can't set the peak
    const sm = curve.map((c,i) => { const w = curve.slice(Math.max(0,i-1), i+2); const hp = w.reduce((s,x)=>s+x.hp,0)/w.length;
      return {rpm:c.rpm, hp:+hp.toFixed(1), whp:+(hp*(1-DYNO.loss)).toFixed(1), tq:+(hp*5252/c.rpm).toFixed(1)}; });
    curve.splice(0, curve.length, ...sm);
    const pk = curve.reduce((a,c)=>c.hp>a.hp?c:a), pt = curve.reduce((a,c)=>c.tq>a.tq?c:a);
    const ratedAtPk = ratedHp(pk.rpm);
    return {curve, peakWhp:pk.whp, peakHp:pk.hp, peakHpRpm:pk.rpm, peakTq:pt.tq, peakTqRpm:pt.rpm,
      pctOfRated: pk.hp/ratedAtPk*100, rpmFrom:Math.round(seg[0].rpm), rpmTo:Math.round(seg[seg.length-1].rpm), secs:+dur.toFixed(1)};
  },
  chart(r){
    const W=340,H=200,x0=34,y0=10,x1=W-8,y1=H-24, rMin=1000, rMax=6000, yMax=280;
    const X = rpm => x0+(rpm-rMin)/(rMax-rMin)*(x1-x0), Y = v => y1-(v/yMax)*(y1-y0);
    const line = (pts, col, dash) => `<polyline fill="none" stroke="${col}" stroke-width="2.5" ${dash?'stroke-dasharray="5 4"':''} points="${pts.map(p=>X(p[0]).toFixed(1)+","+Y(p[1]).toFixed(1)).join(" ")}"/>`;
    const rated = []; for(let rpm=1000;rpm<=6000;rpm+=100) rated.push(rpm);
    let g = "";
    for(let v=0; v<=yMax; v+=50) g += `<line x1="${x0}" x2="${x1}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${x0-4}" y="${Y(v)+4}" font-size="10" text-anchor="end" fill="var(--dim)">${v}</text>`;
    for(let rpm=1000; rpm<=6000; rpm+=1000) g += `<text x="${X(rpm)}" y="${H-8}" font-size="10" text-anchor="middle" fill="var(--dim)">${rpm/1000}k</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:520px;display:block">${g}
      ${line(rated.map(r=>[r,ratedHp(r)]),"var(--dim)",true)}${line(rated.map(r=>[r,ratedTq(r)]),"var(--dim)",true)}
      ${line(r.curve.map(c=>[c.rpm,c.hp]),"var(--accent)")}${line(r.curve.map(c=>[c.rpm,c.tq]),"var(--warn)")}</svg>
      <div class="muted" style="font-size:12px;margin-top:4px"><span style="color:var(--accent)">━</span> est. hp &nbsp; <span style="color:var(--warn)">━</span> est. lb·ft &nbsp; ┅ factory rating (approx.)</div>`;
  },
  resultHtml(r){
    return `${this.chart(r)}<div class="sumgrid">
      <span>Peak at the wheels</span><b>${r.peakWhp.toFixed(0)} whp at ${r.peakHpRpm} rpm</b>
      <span>Est. at the crank</span><b>${r.peakHp.toFixed(0)} hp (rated 236)</b>
      <span>Est. peak torque</span><b>${r.peakTq.toFixed(0)} lb·ft at ${r.peakTqRpm} rpm</b>
      <span>vs factory at that rpm</span><b>${r.pctOfRated.toFixed(0)}%</b>
      <span>Pull</span><b>${r.rpmFrom} to ${r.rpmTo} rpm, ${r.secs}s</b></div>`;
  },
  showResult(r){
    $("modalCard").innerHTML = `<h3 style="margin:0">Dyno result${r.demo?" (demo)":""}</h3>${this.resultHtml(r)}
      <p class="muted">Estimates. Repeat 2 or 3 runs in the same spot and compare. Wind, grade and weight all shift the number.</p>
      <div class="row"><button id="dAgain">Run again</button><button class="ghost" id="dClose">Close</button></div>`;
    $("dAgain").onclick = () => this.open(); $("dClose").onclick = () => App.closeModal();
  },
  renderLast(){
    const el = $("dynoLast"); if(!el) return;
    if($("dynoWeight") && !$("dynoWeight").value) $("dynoWeight").value = S.vehicle.weight;
    const runs = S.dyno;
    el.innerHTML = runs.length ? `<div class="lab muted">LAST RUN · ${new Date(runs[0].at).toLocaleDateString()}${runs[0].demo?" (demo)":""}</div>${this.resultHtml(runs[0])}
      ${runs.length>1?`<div class="muted" style="font-size:13px">Earlier: ${runs.slice(1).map(x=>`${x.peakHp.toFixed(0)} hp (${new Date(x.at).toLocaleDateString()})`).join(" · ")}</div>`:""}` : "";
  },
  // Demo: simulate a 3rd gear pull with a healthy engine at 95% of rating
  simulate(){
    const m = S.vehicle.weight*0.4536, rpmPerMph = 72;
    let mph = 22, t = 0, i = 0;
    const timer = setInterval(() => {
      for(let k=0;k<3;k++){
        const rpm = mph*rpmPerMph, v = mph*0.44704;
        const whp = ratedHp(rpm)*0.95*(1-DYNO.loss), P = whp*745.7;
        const a = (P/v - DYNO.crr*m*DYNO.g - 0.5*this.rho*DYNO.cda*v*v)/(m*DYNO.k);
        mph += a*0.1/0.44704; t += 0.1;
      }
      const rpm = mph*rpmPerMph, up = rpm > 5800;
      const sm = {t, mph: Math.round(mph*1.609)/1.609, rpm: up ? rpm*0.68 : rpm + (Math.random()-.5)*30, tps: 100, maf: rpm*0.031};
      this.add(sm);
      if(this.state !== "pull" && this.state !== "armed" || ++i > 300) clearInterval(timer);
    }, 50);
  },
};


/* =====================================================================
   Fuel economy (from airflow, corrected by fuel trims and fill ups)
   ===================================================================== */
const GAS_G_PER_GAL = 2798;  // gasoline density about 6.17 lb/gal
let fuelLastT = null;
function fuelTick(dtOverride){
  const now = performance.now();
  const dt = dtOverride ?? (fuelLastT ? (now - fuelLastT)/1000 : 0);
  fuelLastT = now;
  if(!(dt > 0 && dt < 10) || L.maf == null || (L.rpm||0) < 300) { L.gph = null; L.mpgNow = null; return; }
  const trims = [L.stft1,L.ltft1,L.stft2,L.ltft2].map(v=>v||0);
  const trimF = 1 + ((trims[0]+trims[1]) + (trims[2]+trims[3]))/2/100;
  const gph = L.maf * 3600 / (14.7 * GAS_G_PER_GAL) * trimF * S.fuel.cal;
  const gal = gph * dt / 3600, mi = (L.mph||0) * dt / 3600;
  L.gph = gph; L.mpgNow = (L.mph||0) > 3 ? L.mph / gph : null;
  const F = S.fuel;
  F.tripGal += gal; F.tripMi += mi; F.lifeGal += gal; F.lifeMi += mi; F.fillGal += gal; F.fillMi += mi;
}
const mpgOf = (mi, gal) => gal > 0.05 ? mi/gal : null;

/* =====================================================================
   Mileage
   ===================================================================== */
function updateMilesFromDist(){
  if(L.dist == null) return;
  if(S.lastDist == null){ S.lastDist = L.dist; save(); return; }
  let delta = L.dist - S.lastDist;
  if(delta < 0){ log("Distance counter reset (codes cleared). Continuing from here."); delta = 0; }
  if(delta > 0 && delta < 500){ S.odo += delta; }
  S.lastDist = L.dist; save();
}
let gpsWatch = null, gpsLast = null;
function startGps(){
  if(!navigator.geolocation || gpsWatch != null) return;
  gpsWatch = navigator.geolocation.watchPosition(p => {
    if(App.mode === "obd") { gpsLast = p; return; }    // adapter is counting
    if(gpsLast && p.coords.accuracy < 50){
      const mi = haversine(gpsLast.coords, p.coords);
      if(mi > 0.005 && mi < 2){ S.odo += mi; save(); }
    }
    gpsLast = p;
  }, () => {}, {enableHighAccuracy:true, maximumAge:5000});
}
function stopGps(){ if(gpsWatch!=null){ navigator.geolocation.clearWatch(gpsWatch); gpsWatch=null; gpsLast=null; } }
function haversine(a,b){
  const R=3958.8, r=x=>x*Math.PI/180;
  const dLat=r(b.latitude-a.latitude), dLon=r(b.longitude-a.longitude);
  const h=Math.sin(dLat/2)**2+Math.cos(r(a.latitude))*Math.cos(r(b.latitude))*Math.sin(dLon/2)**2;
  return 2*R*Math.asin(Math.sqrt(h));
}
