/**
 * TacoDash trip upload and processing
 *
 * Every finished drive from TacoDash is handled here the moment it uploads:
 *   1. Raw files saved to My Drive/TacoDash/trips  (.csv every second, -summary.txt, .json)
 *   2. One row appended to My Drive/TacoDash/trip_log.csv
 *   3. My Drive/TacoDash/service_status.csv rewritten from the latest odometer
 *   4. An email to you, only if something needs attention:
 *        new trouble code, coolant over 230 F, trans fluid over 240 F,
 *        battery under 13.0 V while running, fuel trims beyond +/-10%,
 *        or a service item that just became due soon (500 mi / 14 days) or due.
 *      Each trouble code and each service status change is emailed once, not every trip.
 *
 * With Google Drive for desktop on the ThinkPad, the TacoDash folder shows up there automatically.
 *
 * Setup (or update):
 * 1. script.google.com > your TacoDash project (or New project). Replace everything with this file.
 * 2. Change UPLOAD_KEY below to your own private key (same key goes in TacoDash). Don't commit it.
 * 3. First deploy: Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 *    Updating: Deploy > Manage deployments > pencil icon > Version: New version > Deploy.
 *    (Updating this way keeps the same /exec address, so nothing changes in the app.)
 * 4. Approve access when asked. It needs Drive (files) and Gmail send (alerts).
 * 5. Copy the Web app URL (ends in /exec) into TacoDash > Setup > Trip upload, then tap Test upload.
 */
const UPLOAD_KEY = 'CHANGE_ME';
const ROOT_PATH = ['TacoDash'];
const ALERT_EMAIL = '';   // leave blank to send alerts to the Google account that owns this script

const LIMITS = { coolant: 230, trans: 240, voltsLow: 13.0, trim: 10, soonMiles: 500, soonDays: 14 };

const TRIP_COLS = ['Date', 'Start', 'Minutes', 'Miles', 'MPG (est)', 'Odometer end',
  'Coolant max F', 'Trans max F', 'Intake air max F', 'Battery min V', 'Battery avg V', 'Knock events',
  'Idle trim B1 %', 'Idle trim B2 %', 'Cruise trim B1 %', 'Cruise trim B2 %', 'Trouble codes', 'Smog', 'Flags', 'File'];
const SVC_COLS = ['Item', 'Every mi', 'Every months', 'Last done mi', 'Last done date',
  'Next due mi', 'Next due date', 'Miles left', 'Days left', 'Status'];

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.key !== UPLOAD_KEY) return reply({ ok: false, error: 'wrong key' });
    const root = getFolder(ROOT_PATH);
    const trips = getFolder(ROOT_PATH.concat('trips'));
    // A test only proves the script can write to Drive: one file, replaced each time
    if (body.meta && body.meta.test) {
      writeText(root, 'upload-test.txt', 'TacoDash test upload OK at ' + new Date() + '\n');
      return reply({ ok: true, test: true });
    }
    const name = String(body.filename || ('tacodash-drive-' + Date.now())).replace(/[^\w.-]/g, '_');
    if (trips.getFilesByName(name + '.csv').hasNext()) return reply({ ok: true, duplicate: true, name: name });

    trips.createFile(name + '.csv', body.csv || '', MimeType.CSV);
    if (body.summary) trips.createFile(name + '-summary.txt', body.summary, MimeType.PLAIN_TEXT);
    if (body.meta) trips.createFile(name + '.json', JSON.stringify(body.meta, null, 1), MimeType.PLAIN_TEXT);

    const meta = body.meta || {};

    const flags = tripFlags(meta);
    appendCsv(root, 'trip_log.csv', TRIP_COLS, tripRow(meta, flags, name));

    let svcChanges = [];
    if (Array.isArray(meta.services) && meta.odoEnd) {
      const rows = serviceRows(meta.services, meta.odoEnd, new Date(meta.end || Date.now()));
      writeCsv(root, 'service_status.csv', SVC_COLS, rows.map(r => SVC_COLS.map(c => r[c])));
      svcChanges = serviceChanges(rows);
    }

    const newCodes = newTroubleCodes(meta.dtcs || []);
    if (flags.length || svcChanges.length || newCodes.length) {
      sendAlert(meta, flags, svcChanges, newCodes, body.summary || '');
    }
    return reply({ ok: true, name: name, flags: flags.length, service: svcChanges.length, codes: newCodes.length });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

function doGet() {
  return reply({ ok: true, service: 'tacodash trip upload' });
}

// ---------- Trip checks ----------
function tripFlags(m) {
  const f = [];
  if (m.coolantMax != null && m.coolantMax > LIMITS.coolant) f.push('Coolant hit ' + Math.round(m.coolantMax) + ' F (limit ' + LIMITS.coolant + ')');
  if (m.transMax != null && m.transMax > LIMITS.trans) f.push('Trans fluid hit ' + Math.round(m.transMax) + ' F (limit ' + LIMITS.trans + ')');
  if (m.voltsMin != null && m.voltsMin < LIMITS.voltsLow) f.push('Battery dropped to ' + m.voltsMin.toFixed(1) + ' V while running (charging system check)');
  [['idle', 'idle'], ['cruise', 'cruise']].forEach(function (p) {
    const c = m[p[0]];
    if (!c || c.n < 5) return;
    [['b1', 'bank 1'], ['b2', 'bank 2']].forEach(function (b) {
      const v = c[b[0]];
      if (v != null && Math.abs(v) > LIMITS.trim) f.push('Fuel trim ' + (v > 0 ? '+' : '') + v.toFixed(1) + '% at ' + p[1] + ', ' + b[1] + (v > 0 ? ' (running lean)' : ' (running rich)'));
    });
  });
  return f;
}

function tripRow(m, flags, name) {
  const d = new Date(m.start || Date.now());
  const n = function (v, dp) { return v == null ? '' : Number(v).toFixed(dp || 0); };
  const tr = function (c, k) { return c && c.n >= 5 && c[k] != null ? c[k].toFixed(1) : ''; };
  return [
    Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd'),
    Utilities.formatDate(d, Session.getScriptTimeZone(), 'HH:mm'),
    n(m.minutes), n(m.miles, 1), n(m.mpg, 1), n(m.odoEnd),
    n(m.coolantMax), n(m.transMax), n(m.iatMax), n(m.voltsMin, 1), n(m.voltsAvg, 1), n(m.knock),
    tr(m.idle, 'b1'), tr(m.idle, 'b2'), tr(m.cruise, 'b1'), tr(m.cruise, 'b2'),
    (m.dtcs || []).join(' / '), m.smog || '', flags.join(' / '), name,
  ];
}

// ---------- Service schedule ----------
function serviceRows(services, odo, now) {
  return services.map(function (s) {
    const r = { 'Item': s.name, 'Every mi': s.miles || '', 'Every months': s.months || '',
      'Last done mi': s.lastMiles == null ? '' : s.lastMiles, 'Last done date': s.lastDate || '',
      'Next due mi': '', 'Next due date': '', 'Miles left': '', 'Days left': '', 'Status': 'NO RECORD' };
    if (s.lastMiles == null) { r.Status = 'DUE'; r.note = 'no record'; return r; }
    let status = 'OK';
    if (s.miles) {
      const due = s.lastMiles + s.miles, left = Math.round(due - odo);
      r['Next due mi'] = due; r['Miles left'] = left;
      if (left <= 0) status = 'DUE'; else if (left <= LIMITS.soonMiles) status = 'SOON';
    }
    if (s.months && s.lastDate) {
      const p = s.lastDate.split('-').map(Number);
      const dueDate = new Date(p[0], p[1] - 1 + s.months, p[2]);
      const days = Math.round((dueDate - now) / 864e5);
      r['Next due date'] = Utilities.formatDate(dueDate, Session.getScriptTimeZone(), 'yyyy-MM-dd');
      r['Days left'] = days;
      if (days <= 0) status = 'DUE'; else if (days <= LIMITS.soonDays && status === 'OK') status = 'SOON';
    }
    r.Status = status;
    return r;
  });
}

function left(v, unit) { return v === '' ? '' : v < 0 ? (-v) + ' ' + unit + ' overdue' : v + ' ' + unit + ' left'; }

// Only report items whose status changed since the last trip, so you hear about each one once.
function serviceChanges(rows) {
  const props = PropertiesService.getScriptProperties();
  const prev = JSON.parse(props.getProperty('svcStatus') || '{}');
  const next = {}, changes = [];
  rows.forEach(function (r) {
    next[r.Item] = r.Status;
    if ((r.Status === 'DUE' || r.Status === 'SOON') && prev[r.Item] !== r.Status) {
      const why = r.note === 'no record' ? 'no record of it ever being done'
        : [left(r['Miles left'], 'mi'), left(r['Days left'], 'days')].filter(String).join(', ');
      changes.push(r.Item + ': ' + r.Status + ' (' + why + ')');
    }
  });
  props.setProperty('svcStatus', JSON.stringify(next));
  return changes;
}

function newTroubleCodes(dtcs) {
  const props = PropertiesService.getScriptProperties();
  const seen = JSON.parse(props.getProperty('seenCodes') || '[]');
  const fresh = dtcs.filter(function (c) { return seen.indexOf(c) < 0; });
  // Forget codes that cleared, so a code that comes back is reported again
  props.setProperty('seenCodes', JSON.stringify(dtcs));
  return fresh;
}

// ---------- Email ----------
function sendAlert(m, flags, svc, codes, summary) {
  const to = ALERT_EMAIL || Session.getEffectiveUser().getEmail();
  const when = Utilities.formatDate(new Date(m.start || Date.now()), Session.getScriptTimeZone(), 'EEE MMM d, h:mm a');
  const parts = [];
  if (codes.length) parts.push('NEW TROUBLE CODES\n  ' + codes.join('\n  '));
  if (flags.length) parts.push('THIS DRIVE\n  ' + flags.join('\n  '));
  if (svc.length) parts.push('SERVICE\n  ' + svc.join('\n  '));
  const subject = 'TacoDash: ' + (codes.length ? 'trouble code ' + codes[0] : flags.length ? flags[0] : svc[0]);
  MailApp.sendEmail(to, subject.slice(0, 120),
    'Drive on ' + when + ', odometer ' + (m.odoEnd || '?') + ' mi\n\n' + parts.join('\n\n') +
    '\n\n---\n' + summary + '\n\nFull log: My Drive/TacoDash');
}

// ---------- Drive helpers ----------
function getFolder(path) {
  let folder = DriveApp.getRootFolder();
  path.forEach(function (n) {
    const it = folder.getFoldersByName(n);
    folder = it.hasNext() ? it.next() : folder.createFolder(n);
  });
  return folder;
}

function csvLine(cells) {
  return cells.map(function (v) {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',');
}

function appendCsv(folder, name, header, row) {
  const it = folder.getFilesByName(name);
  if (it.hasNext()) {
    const f = it.next(), old = f.getBlob().getDataAsString().replace(/\s+$/, '');
    f.setContent(old + '\n' + csvLine(row) + '\n');
  } else {
    folder.createFile(name, csvLine(header) + '\n' + csvLine(row) + '\n', MimeType.CSV);
  }
}

function writeText(folder, name, text) {
  const it = folder.getFilesByName(name);
  if (it.hasNext()) it.next().setContent(text); else folder.createFile(name, text, MimeType.PLAIN_TEXT);
}

function writeCsv(folder, name, header, rows) {
  const text = [header].concat(rows).map(csvLine).join('\n') + '\n';
  const it = folder.getFilesByName(name);
  if (it.hasNext()) it.next().setContent(text); else folder.createFile(name, text, MimeType.CSV);
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
