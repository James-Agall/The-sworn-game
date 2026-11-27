// Layers tab storage: client/public/rig/layers/<set>/layers.json (validated with shared/layers.ts, written in its stable
// text format) and the atlas PNGs <set>/<look>/<layer>-<clip>.png. One save = one transaction: the server checks the
// base hash (409 when the file changed on disk), validates the whole file, checks every PNG (name pattern, referenced by
// the file, decodes, exact atlas size, byte limit), then writes the PNGs and layers.json atomically with backups.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { ATLAS_PATH_RE, atlasSize, formatLayers, LAYER_LIMITS, LAYER_SET_RE, LAYERS_FILE, validateLayers, type LayersFile } from "../shared/layers.ts";
import { HttpError, LAYERS_BASE, resolveReadable } from "./paths.ts";
import { decodePNG, isPng } from "./png.ts";
import { sha256 } from "./sets.ts";
import { Backup, writeWithBackup } from "./store.ts";

export const LAYERS_DIR = LAYERS_BASE.join("/");

export async function listLayerSets(root: string) {
  let names: string[] = [];
  try { names = (await readdir(path.join(root, ...LAYERS_BASE), { withFileTypes: true })).filter((e) => e.isDirectory() && LAYER_SET_RE.test(e.name)).map((e) => e.name).sort(); } catch { /* none yet */ }
  const out: { set: string; looks: number; clips: number; errors: number }[] = [];
  for (const set of names) {
    const r = await readLayers(root, set).catch(() => null);
    const f = r?.file as LayersFile | null;
    out.push({ set, looks: f && f.looks ? Object.keys(f.looks).length : 0, clips: f && f.clips ? Object.keys(f.clips).length : 0, errors: r ? r.errors.length : 1 });
  }
  return out;
}

export async function readLayers(root: string, set: string): Promise<{ set: string; path: string; hash: string; text: string | null; file: unknown; errors: string[] }> {
  if (!LAYER_SET_RE.test(set)) throw new HttpError(400, "bad layer set name");
  const rel = `${LAYERS_DIR}/${set}/${LAYERS_FILE}`, abs = await resolveReadable(root, rel);
  if (!abs) return { set, path: rel, hash: "none", text: null, file: null, errors: [] };
  const text = await readFile(abs, "utf8");
  let file: unknown = null, errors: string[];
  try { file = JSON.parse(text); errors = validateLayers(file, set); } catch (e) { errors = ["layers.json is not JSON: " + (e as Error).message]; }
  return { set, path: rel, hash: sha256(text), text, file, errors };
}

export async function saveLayers(root: string, set: string, body: Record<string, unknown>, log: (s: string) => void = () => {}) {
  if (!LAYER_SET_RE.test(set)) throw new HttpError(400, "bad layer set name");
  const cur = await readLayers(root, set);
  if (body.baseHash !== cur.hash) throw new HttpError(409, "layers.json changed on disk since you loaded it; reload the Layers tab");
  const errs = validateLayers(body.file, set);
  if (errs.length) throw new HttpError(400, "invalid layers.json: " + errs.slice(0, 12).join("; "));
  const file = body.file as LayersFile, text = formatLayers(file);
  if (text.length > LAYER_LIMITS.fileBytes) throw new HttpError(413, "layers.json too large");
  const files = (body.files ?? {}) as Record<string, unknown>;
  if (!files || typeof files !== "object" || Array.isArray(files)) throw new HttpError(400, "files must be an object");
  // every PNG must be the atlas of a look in the NEW file, with exactly that atlas's pixel size
  const atlases = new Map<string, { w: number; h: number }>();
  for (const lk of Object.values(file.looks)) for (const at of Object.values(lk.atlases)) atlases.set(at.file, atlasSize(at));
  const pngs = new Map<string, Buffer>();
  for (const [name, b64] of Object.entries(files)) {
    if (!ATLAS_PATH_RE.test(name)) throw new HttpError(400, "bad atlas name: " + name);
    const want = atlases.get(name);
    if (!want) throw new HttpError(400, `${name}: not an atlas of any look in layers.json`);
    if (typeof b64 !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) throw new HttpError(400, `${name}: PNG must be base64`);
    const buf = Buffer.from(b64, "base64");
    if (buf.length > LAYER_LIMITS.atlasBytes) throw new HttpError(413, `${name}: PNG too large`);
    if (!isPng(buf)) throw new HttpError(400, `${name}: not a PNG`);
    let img;
    try { img = decodePNG(buf); } catch (e) { throw new HttpError(400, `${name}: PNG does not decode (${(e as Error).message})`); }
    if (img.w !== want.w || img.h !== want.h) throw new HttpError(400, `${name}: PNG is ${img.w}x${img.h}, the atlas entry says ${want.w}x${want.h}`);
    pngs.set(name, buf);
  }
  // atlases the file references must exist after the save
  for (const f of atlases.keys()) {
    if (pngs.has(f)) continue;
    if (!(await resolveReadable(root, `${LAYERS_DIR}/${set}/${f}`))) throw new HttpError(400, `${f}: referenced by layers.json but not on disk and not sent`);
  }
  const backup = new Backup(root), written: string[] = [];
  for (const [name, buf] of pngs) { await writeWithBackup(root, backup, `${LAYERS_DIR}/${set}/${name}`, buf); written.push(name); }
  if (text !== cur.text) { await writeWithBackup(root, backup, `${LAYERS_DIR}/${set}/${LAYERS_FILE}`, text); written.push(LAYERS_FILE); }
  await backup.prune();
  log(`layers ${set}: ${written.length} file(s) written${backup.dirRel ? ", backup " + backup.dirRel : ""}`);
  return { ok: true as const, set, path: cur.path, hash: sha256(text), written, backup: backup.dirRel };
}
