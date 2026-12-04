const { cp, mkdir, mkdtemp, rename, stat, rm } = require("node:fs/promises");
const { join } = require("node:path");

// Chromium stores the classroom origin's localStorage in the persistent Electron partition.
// Import a snapshot on first launch; each installed version then owns its own database.
async function inheritFavorites(app) {
  if (app.commandLine.hasSwitch("user-data-dir")) return;
  const partition = join("Partitions", "georisiko-classroom", "Local Storage");
  const source = join(app.getPath("appData"), "GeoRisiko G6.9.2", partition, "leveldb");
  const parent = join(app.getPath("sessionData"), partition);
  const target = join(parent, "leveldb");
  if (source === target || await stat(target).catch(() => undefined)) return;
  if (!await stat(join(source, "CURRENT")).catch(() => undefined)) return;
  await mkdir(parent, {recursive: true});
  const stage = await mkdtemp(join(parent, "import-"));
  try {
    await cp(source, stage, {recursive:true,filter:path=>!path.endsWith("/LOCK")});
    await rename(stage, target);
  } finally { await rm(stage, {recursive:true,force:true}); }
}
module.exports = { inheritFavorites };
