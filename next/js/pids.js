"use strict";
/* =====================================================================
   Truck data: turns raw adapter replies into numbers
   Standard OBD2 (mode 01) plus Toyota transmission temps (mode 21).
   ===================================================================== */

/* =====================================================================
   Standard OBD2 decoding (Mode 01)
   ===================================================================== */
const C2F = c => c*9/5+32;
const PIDS = {
  "0105": {pid:0x05, f:d => C2F(d[0]-40),                key:"coolant"},
  "010C": {pid:0x0C, f:d => (d[0]*256+d[1])/4,           key:"rpm"},
  "010D": {pid:0x0D, f:d => d[0]*0.621371*tireFactor(),  key:"mph"},
  "0104": {pid:0x04, f:d => d[0]*100/255,                key:"load"},
  "010E": {pid:0x0E, f:d => d[0]/2-64,                   key:"timing"},
  "010F": {pid:0x0F, f:d => C2F(d[0]-40),                key:"iat"},
  "0110": {pid:0x10, f:d => (d[0]*256+d[1])/100,         key:"maf"},
  "0111": {pid:0x11, f:d => d[0]*100/255,                key:"tps"},
  "0106": {pid:0x06, f:d => (d[0]-128)*100/128,          key:"stft1"},
  "0107": {pid:0x07, f:d => (d[0]-128)*100/128,          key:"ltft1"},
  "0108": {pid:0x08, f:d => (d[0]-128)*100/128,          key:"stft2"},
  "0109": {pid:0x09, f:d => (d[0]-128)*100/128,          key:"ltft2"},
  "012F": {pid:0x2F, f:d => d[0]*100/255,                key:"fuel"},
  "0133": {pid:0x33, f:d => d[0]*0.2953,                 key:"baro"},
  "0131": {pid:0x31, f:d => (d[0]*256+d[1])*0.621371*tireFactor(), key:"dist"},  // miles since codes cleared
  "0130": {pid:0x30, f:d => d[0],                         key:"warmups"}, // warm ups since codes cleared
};
const FAST = ["010C","010D","0105","010E","0104","0110","0111"];
const SLOW = ["0106","0107","0108","0109","010F","012F","0131","0130","0133"];

async function readPid(elm, code){
  const def = PIDS[code];
  const r = await elm.cmd(code);
  const d = dataAfter(toBytes(r), 0x41, def.pid);
  if(d && d.length){ const v = def.f(d); if(isFinite(v)) L[def.key] = v; }
}
async function readVolts(elm){
  const r = await elm.cmd("ATRV");
  const m = r.match(/(\d+(\.\d+)?)\s*V/i);
  if(m){
    L.voltsRaw = parseFloat(m[1]);
    L.volts = +(L.voltsRaw + (S.voltsCal.offset || 0)).toFixed(2);
  }
}

/* =====================================================================
   Toyota specific: transmission temperature (auto detect)
   ===================================================================== */
async function detectTrans(elm){
  const tries = S.transProfile ? [S.transProfile] : [];
  for(const header of ["", "7E0", "7E1"]){
    for(const c of TRANS_CANDIDATES) tries.push({...c, header});
  }
  for(const t of tries){
    if(t.header) await elm.cmd("ATSH"+t.header); else await elm.cmd("ATSH7DF");
    const r = await elm.cmd(t.cmd, 3000);
    log(`Trans probe ${t.header||"default"} ${t.cmd}: ${r.replace(/[\r\n]+/g," | ")}`);
    const d = dataAfter(toBytes(r), 0x61, parseInt(t.cmd.slice(2),16));
    if(d && d.length > Math.max(...t.pan)){
      const v = TT(d[t.pan[0]]*256 + d[t.pan[1]]);
      if(v > -40 && v < 350){
        S.transProfile = t; save();
        log(`Trans temp found: ${t.cmd} header ${t.header||"default"} = ${v.toFixed(0)}°F`);
        return t;
      }
    }
  }
  await elm.cmd("ATSH7DF");
  log("Trans temp: no response from known Toyota codes");
  return null;
}
async function readTrans(elm, t){
  const r = await elm.cmd(t.cmd, 3000);
  const d = dataAfter(toBytes(r), 0x61, parseInt(t.cmd.slice(2),16));
  if(!d) return;
  if(d.length > Math.max(...t.pan)){ const v = TT(d[t.pan[0]]*256+d[t.pan[1]]); if(v>-40&&v<350) L.trans = v; }
  if(d.length > Math.max(...t.conv)){ const v = TT(d[t.conv[0]]*256+d[t.conv[1]]); if(v>-40&&v<350) L.tconv = v; }
}
