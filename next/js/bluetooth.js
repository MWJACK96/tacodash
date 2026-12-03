"use strict";
/* =====================================================================
   Bluetooth: finds the OBD adapter and talks to it
   ELM327 commands over Bluetooth Low Energy. Read only.
   ===================================================================== */

/* =====================================================================
   ELM327 over BLE
   ===================================================================== */
class Elm {
  constructor(){ this.dev=null; this.tx=null; this.rx=null; this.buf=""; this.pending=null; this.queue=Promise.resolve(); this.ready=false; }

  async connect(showAll){
    const BT = navigator.bluetooth || navigator.webble;
    if(!BT) throw new Error("This browser has no Bluetooth support. On iPhone or iPad, use the Bluefy browser or turn on the WebBLE Safari extension. On Android, use Chrome.");
    this.step = "opening the Bluetooth list";
    // Default: show only OBD adapters (Vgate broadcasts as IOS-Vlink). "Show all devices" skips the filter.
    const ADAPTER_FILTERS = [{namePrefix:"IOS-Vlink"},{namePrefix:"IOS-"},{namePrefix:"iOS-"},{namePrefix:"Vgate"},{namePrefix:"vLink"},
      {namePrefix:"V-LINK"},{namePrefix:"OBD"},{namePrefix:"OBDII"},{namePrefix:"ELM"},{namePrefix:"Veepeak"},{namePrefix:"VEEPEAK"},
      {services:[u16(0x18f0)]},{services:[u16(0xfff0)]},{services:[u16(0xffe0)]},{services:["e7810a71-73ae-499d-8c15-faa9aef0c3f2"]}];
    log("Step 1: opening Bluetooth device list" + (showAll ? " (all devices)" : " (OBD adapters only)"));
    try{
      this.dev = showAll
        ? await BT.requestDevice({acceptAllDevices:true, optionalServices:BLE_SERVICES})
        : await BT.requestDevice({filters:ADAPTER_FILTERS, optionalServices:BLE_SERVICES});
    }catch(e){
      if(e && e.name === "NotFoundError") throw e;   // user closed the list
      log("Device list failed: "+errText(e)+". Retrying with "+(showAll ? "adapter filters" : "all devices"));
      this.dev = showAll
        ? await BT.requestDevice({filters:ADAPTER_FILTERS, optionalServices:BLE_SERVICES})
        : await BT.requestDevice({acceptAllDevices:true, optionalServices:BLE_SERVICES});
    }
    log("Picked: "+(this.dev.name||"(no name)"));
    try{ this.dev.addEventListener("gattserverdisconnected", () => App.onDisconnected()); }catch(e){ log("No disconnect events: "+errText(e)); }
    this.step = "connecting to the adapter";
    log("Step 2: connecting");
    const server = await this.dev.gatt.connect();
    this.step = "finding the data channel";
    log("Step 3: looking for the data channel");
    let services = [];
    try { services = await server.getPrimaryServices(); log("Services: "+services.map(x=>x.uuid).join(", ")); }
    catch(e){ log("List all services failed: "+errText(e)+". Trying known ones"); }
    if(!services.length){
      for(const u of BLE_SERVICES){
        try{ services.push(await server.getPrimaryService(u)); log("Found service "+u); }catch(e){}
      }
    }
    for(const svc of services){
      let chars = [];
      try { chars = await svc.getCharacteristics(); } catch(e){ log("Chars on "+svc.uuid+" failed: "+errText(e)); continue; }
      log(svc.uuid+": "+chars.map(c=>c.uuid.slice(4,8)+"["+["notify","indicate","write","writeWithoutResponse"].filter(k=>c.properties[k]).join("/")+"]").join(" "));
      const both = chars.find(c => (c.properties.notify||c.properties.indicate) && (c.properties.write||c.properties.writeWithoutResponse));
      const notify = both || chars.find(c => c.properties.notify || c.properties.indicate);
      const write  = both || chars.find(c => c.properties.write || c.properties.writeWithoutResponse);
      if(notify && write){ this.rx = notify; this.tx = write; log("Using service "+svc.uuid); break; }
    }
    if(!this.rx) throw new Error("Connected, but couldn't find the adapter's data channel. Copy the log on the Setup tab and send it to Claude.");
    this.step = "starting the data stream";
    log("Step 4: starting notifications");
    await this.rx.startNotifications();
    this.rx.addEventListener("characteristicvaluechanged", e => this.onData(e.target.value));
    this.step = "talking to the adapter";
    log("Step 5: adapter init");
    const z = await this.cmd("ATZ", 4000); log("ATZ: "+z.replace(/[\r\n]+/g," "));
    for(const c of ["ATE0","ATL0","ATS0","ATH0","ATAT1","ATSP0"]) await this.cmd(c, 2000);
    await this.cmd("0100", 8000);   // forces protocol search
    this.ready = true;
    return this.dev.name || "OBD adapter";
  }

  onData(dv){
    let s = ""; for(let i=0;i<dv.byteLength;i++) s += String.fromCharCode(dv.getUint8(i));
    this.buf += s;
    if(this.buf.includes(">") && this.pending){
      const out = this.buf.replace(/>/g,"").trim(); this.buf = "";
      const p = this.pending; this.pending = null; clearTimeout(p.t); p.resolve(out);
    }
  }

  async write(str){
    const data = new TextEncoder().encode(str);
    for(let i=0;i<data.length;i+=20){
      const chunk = data.slice(i,i+20);
      if(this.tx.properties.writeWithoutResponse && this.tx.writeValueWithoutResponse) await this.tx.writeValueWithoutResponse(chunk);
      else await this.tx.writeValue(chunk);
    }
  }

  // Queued so only one command is in flight at a time
  cmd(c, timeout=2500){
    const run = () => new Promise(async (resolve) => {
      this.buf = "";
      const t = setTimeout(() => { this.pending=null; resolve("TIMEOUT"); }, timeout);
      this.pending = {resolve, t};
      try{ await this.write(c+"\r"); }catch(e){ clearTimeout(t); this.pending=null; resolve("ERROR"); }
    });
    const p = this.queue.then(run);
    this.queue = p.catch(()=>{});
    return p;
  }

  disconnect(){ try{ this.dev && this.dev.gatt.connected && this.dev.gatt.disconnect(); }catch(e){} this.ready=false; }
}

// Turn an ELM reply (including CAN multi frame) into a byte array
function toBytes(reply){
  const out = [];
  for(let line of reply.split(/[\r\n]+/)){
    line = line.trim().toUpperCase();
    if(!line || /SEARCHING|NO DATA|ERROR|STOPPED|UNABLE|\?|BUS|TIMEOUT/.test(line)) continue;
    if(/^[0-9A-F]{3}$/.test(line)) continue;          // multi frame length line
    line = line.replace(/^[0-9A-F]:/, "");            // frame index "0:", "1:"
    line = line.replace(/\s+/g,"");
    if(!/^[0-9A-F]+$/.test(line)) continue;
    for(let i=0;i+1<line.length;i+=2) out.push(parseInt(line.substr(i,2),16));
  }
  return out;
}
// Find response data after service+pid header, e.g. 41 0C -> data
function dataAfter(bytes, svc, pid){
  for(let i=0;i<bytes.length-1;i++){
    if(bytes[i]===svc && (pid===undefined || bytes[i+1]===pid)) return bytes.slice(i + (pid===undefined?1:2));
  }
  return null;
}
