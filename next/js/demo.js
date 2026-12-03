"use strict";
/* =====================================================================
   Demo mode: fake truck data for trying the app without a truck
   
   ===================================================================== */

/* =====================================================================
   Demo data (no truck needed)
   ===================================================================== */
function demoTick(t){
  const mph = Math.max(0, 40 + 28*Math.sin(t/25));
  Object.assign(L, {
    coolant: 197 + 4*Math.sin(t/60), trans: 172 + 18*Math.sin(t/80), tconv: 180 + 20*Math.sin(t/80),
    volts: 14.1 + (Math.random()-.5)*.15, mph, rpm: 750 + mph*24 + (Math.random()-.5)*60,
    load: 28 + (Math.random()-.5)*14, timing: 16 + (Math.random()-.5)*6,
    iat: 88 + (Math.random()-.5)*2, maf: 7 + mph*0.42 + (Math.random()-.5)*2, tps: 14 + mph*0.2,
    stft1: (Math.random()-.5)*5, ltft1: 2.3, stft2:(Math.random()-.5)*5, ltft2: 3.1,
    fuel: 62 - t/600, baro: 29.9,
  });
  if(!L.dtcs){
    L.dtcs = [{c:"P0328", t:"Pending"}];
    L.ready = {mil:false, count:0, mons:[
      {name:"Misfire",done:true},{name:"Fuel system",done:true},{name:"Components",done:true},
      {name:"Catalyst",done:true},{name:"EVAP system",done:false},{name:"O2 / A/F sensors",done:true},
      {name:"O2 sensor heaters",done:true},{name:"EGR / VVT",done:true}]};
    L.calIds = ["30480000"]; L.dist = 1840; L.warmups = 40;
    L.freeze = {code:"P0328", readAt:new Date().toISOString(), odo:Math.round(S.odo), values:{coolant:201, rpm:2140, mph:38, load:46, timing:-2.5, iat:118, maf:31.2, tps:21, stft1:3.1, ltft1:4.7, stft2:2.2, ltft2:6.3}};
    if(S.fuel.lifeMi < 1) Object.assign(S.fuel, {tripMi:38.4, tripGal:2.21, lifeMi:2140, lifeGal:121.6, fills:[{date:localDate(new Date(Date.now()-9*864e5)), gal:18.6, mi:331.2, mpg:17.8}]});
    L.healthAt = Date.now();
  }
  S.odo += mph/3600; // 1 s ticks
  fuelTick(1); powerTick();
}
