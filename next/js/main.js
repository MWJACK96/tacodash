"use strict";
/* =====================================================================
   Startup: runs once after every file has loaded
   
   ===================================================================== */

window.addEventListener("beforeunload", save);
App.init();
Sync.init();
Rec.init();
Knock.render();
Knock.init();
App.renderVoltsCal();
Dyno.renderLast();
if(!S.vehicle.setup && !new URLSearchParams(location.search).has("demo")) Wizard.open(0);
