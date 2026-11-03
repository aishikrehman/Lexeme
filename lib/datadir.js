"use strict";
// Where everything users own is kept: the database (speakers, settings, word lists, upload history, feedback…)
// and the login sessions. It is OUTSIDE the code folder, so updating the code — git pull, re-uploading, a new
// Toolforge build — never touches it:
//   STORE_DIR if set;
//   on Toolforge, the tool's permanent home ($TOOL_DATA_DIR/lexeme-data). There the code may run inside a build
//     container that is replaced on every restart, so nothing beside the code would survive;
//   otherwise a "lexeme-data" folder next to the code folder (e.g. ~/lexeme → ~/lexeme-data).
// Data an earlier version kept elsewhere (next to the code, ./data, ./cache/sessions.json) is copied over once.
const fs = require("fs"), path = require("path");
const CODE = path.join(__dirname, "..");
const BESIDE = path.join(path.dirname(CODE), "lexeme-data");
const TOOLFORGE = !!process.env.TOOL_DATA_DIR;
function pick() {
  if (process.env.STORE_DIR) return path.resolve(process.env.STORE_DIR);
  if (TOOLFORGE) return path.join(process.env.TOOL_DATA_DIR, "lexeme-data");
  try { fs.mkdirSync(BESIDE, { recursive: true }); fs.accessSync(BESIDE, fs.constants.W_OK); return BESIDE; }
  catch (e) { return path.join(CODE, "data"); } // no write access beside the code: fall back to inside it
}
const DATA = pick();
fs.mkdirSync(DATA, { recursive: true });
// where older versions may have left things: every database found is merged in (lib/store.js), sessions copied once
const OLD = {
  dbs: [path.join(BESIDE, "lexeme.db"), path.join(CODE, "data", "lexeme.db"),
    ...(TOOLFORGE ? [path.join(process.env.TOOL_DATA_DIR, "www", "lexeme-data", "lexeme.db"), path.join(process.env.TOOL_DATA_DIR, "www", "js", "data", "lexeme.db"), path.join(process.env.TOOL_DATA_DIR, "data", "lexeme.db")] : [])]
    .filter((f, i, a) => path.dirname(f) !== DATA && a.indexOf(f) === i),
  sessions: [path.join(BESIDE, "sessions.json"), path.join(CODE, "cache", "sessions.json"),
    ...(TOOLFORGE ? [path.join(process.env.TOOL_DATA_DIR, "www", "lexeme-data", "sessions.json"), path.join(process.env.TOOL_DATA_DIR, "www", "js", "cache", "sessions.json")] : [])]
    .filter((f, i, a) => path.dirname(f) !== DATA && a.indexOf(f) === i),
};
// Toolforge's home is on NFS, where SQLite's WAL mode (shared memory) is not safe: use the classic journal there.
const JOURNAL = /^(WAL|DELETE|TRUNCATE)$/i.test(process.env.SQLITE_JOURNAL || "") ? process.env.SQLITE_JOURNAL.toUpperCase() : TOOLFORGE ? "DELETE" : "WAL";
module.exports = { DATA, OLD, JOURNAL, TOOLFORGE, file: name => path.join(DATA, name) };
