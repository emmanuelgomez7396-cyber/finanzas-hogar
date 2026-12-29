// Imita en local lo justo de Supabase (acceso y datos) sobre la base de prueba, con los permisos reales. Solo para pruebas.
import http from "node:http";
import { registerHooks } from "node:module";
import { crearBase } from "./base.mjs";
const db = await crearBase(true);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const usuarios = new Map();
const id = (x) => { if (!/^[a-z_]+$/.test(x)) throw new Error("nombre inválido"); return `"${x}"`; };
// Las cuentas "dospasos…" tienen verificación en dos pasos; el código bueno es 123456.
const factores = (u) => (u.email.startsWith("dospasos") ? [{ id: "f".repeat(8), factor_type: "totp", status: "verified", created_at: "2027-01-01T00:00:00Z", updated_at: "2027-01-01T00:00:00Z" }] : []);
const sesion = (u, aal = "aal1") => { const exp = 4102444800; const user = { id: u.id, aud: "authenticated", role: "authenticated", email: u.email, factors: factores(u), app_metadata: {}, user_metadata: {}, created_at: "2027-01-01T00:00:00Z" };
  return { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: u.id, role: "authenticated", aal, amr: [{ method: "password", timestamp: Date.UTC(2027, 0, 12, 14) / 1000 }], exp, session_id: u.id })}.${b64("firma")}`, token_type: "bearer", expires_in: 1e8, expires_at: exp, refresh_token: u.id, user }; };
const OPS = { eq: "=", gte: ">=", lte: "<=", lt: "<", gt: ">" };
// Código inicial de prueba y función real de registro.
export const INICIAL = "0".repeat(32);
await db.exec(`insert into privado.invitaciones(codigo_hash) values(sha256('${INICIAL}'))`);
registerHooks({ resolve: (e, c, sig) => sig(e.replace(/^npm:(@supabase\/supabase-js)@2$/, "$1"), c) });
let registro;
const PUERTO = Number(process.env.PUERTO ?? 54321);
globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: `http://127.0.0.1:${PUERTO}`, SUPABASE_SERVICE_ROLE_KEY: "clave-servicio" })[k] }, serve: (f) => { registro = f; } };
await import("../supabase/functions/finanzas-registro/index.ts");
async function registrar(req, res, t) {
  const r = await registro(new Request("http://x", { method: req.method, headers: { "content-type": "application/json" }, body: req.method === "POST" ? t : undefined }));
  res.writeHead(r.status, { ...Object.fromEntries(r.headers), "access-control-allow-origin": "*" }); res.end(await r.text());
}
let cola = Promise.resolve();
http.createServer((req, res) => { let t = ""; req.on("data", (d) => (t += d)); req.on("end", () => { if (req.url.endsWith("/finanzas-registro")) return registrar(req, res, t); cola = cola.then(() => atender(req, res, t)); }); }).listen(PUERTO);
async function atender(req, res, texto) {
  const cab = { "access-control-allow-origin": "*", "access-control-allow-headers": "*, authorization", "access-control-allow-methods": "*", "content-type": "application/json" };
  const fin = (c, o) => { res.writeHead(c, cab); res.end(c === 204 ? "" : JSON.stringify(o)); };
  if (req.method === "OPTIONS") return fin(200, {});
  const url = new URL(req.url, "http://x"), cuerpo = texto ? JSON.parse(texto) : null;
  try {
    if (url.pathname.startsWith("/auth/v1/")) {
      const r = url.pathname.slice(9);
      if (r === "admin/users") {
        if (req.headers.apikey !== "clave-servicio") return fin(403, { msg: "no" });
        if (usuarios.has(cuerpo.email)) return fin(422, { code: "email_exists", error_code: "email_exists", msg: "existe" });
        const u = { ...cuerpo, id: crypto.randomUUID() };
        await db.exec(`reset role;insert into auth.users values('${u.id}',now())`); usuarios.set(u.email, u); return fin(200, sesion(u).user);
      }
      if (r === "signup") { const u = { ...cuerpo, id: crypto.randomUUID() }; usuarios.set(u.email, u); await db.exec(`reset role;insert into auth.users values('${u.id}')`); return fin(200, sesion(u)); }
      if (r === "token") { const u = cuerpo.refresh_token ? [...usuarios.values()].find((x) => x.id === cuerpo.refresh_token) : usuarios.get(cuerpo.email); return u && (cuerpo.refresh_token || u.password === cuerpo.password) ? fin(200, sesion(u)) : fin(400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }); }
      const sub = JSON.parse(Buffer.from(req.headers.authorization.split(".")[1], "base64url")).sub;
      if (r === "user") return fin(200, sesion([...usuarios.values()].find((x) => x.id === sub)).user);
      if (r.endsWith("/challenge")) return fin(200, { id: "reto", type: "totp", expires_at: 4102444800 });
      if (r.endsWith("/verify")) return cuerpo.code === "123456" ? fin(200, sesion([...usuarios.values()].find((x) => x.id === sub), "aal2")) : fin(422, { code: "mfa_verification_failed", error_code: "mfa_verification_failed", msg: "Invalid TOTP code entered" });
      return fin(204);
    }
    let sub = ""; try { sub = JSON.parse(Buffer.from(req.headers.authorization.split(".")[1], "base64url")).sub; } catch {}
    const servicio = req.headers.apikey === "clave-servicio";
    await db.exec(`reset role;set role ${servicio ? "service_role" : sub ? "authenticated" : "anon"};set test.uid='${sub}'`);
    const [, , , a, f] = url.pathname.split("/");
    if (a === "rpc") {
      const ks = Object.keys(cuerpo ?? {});
      const vals = ks.map((k) => cuerpo[k]);
      const set = (await db.query(`select bool_or(proretset) s from pg_proc where proname=$1`, [f])).rows[0].s;
      const llamada = `${id(f)}(${ks.map((k, i) => `${k} => $${i + 1}`).join(",")})`;
      if (!set) { // Las que devuelven void no se pueden pasar por to_json.
        const r = await db.query(f === "me_pagaron" ? `select ${llamada}::text j` : `select to_json(${llamada}) j`, vals); return fin(200, r.rows[0].j); }
      const r = await db.query(`select row_to_json(t) j from ${llamada} t`, vals);
      return fin(200, r.rows.map((x) => x.j));
    }
    const p = url.searchParams, args = [], dond = [];
    for (const [k, v] of p) {
      if (["select", "order", "limit", "offset", "on_conflict", "columns"].includes(k)) continue;
      const [op, ...r] = v.split("."); const val = r.join(".");
      if (op === "is") dond.push(`${id(k)} is null`);
      else if (op === "in") { args.push(val.slice(1, -1).split(",")); dond.push(`${id(k)}::text = any($${args.length}::text[])`); if (k === "monto") { dond.pop(); dond.push(`monto = any($${args.length}::numeric[])`); } }
      else { args.push(val); dond.push(`${id(k)} ${OPS[op]} $${args.length}`); }
    }
    const w = dond.length ? " where " + dond.join(" and ") : "";
    const sel = (p.get("select") ?? "*").split(",").map((c) => (c === "*" ? c : id(c))).join(",");
    const quiere = (req.headers.prefer ?? "").includes("return=representation");
    let sql;
    if (req.method === "GET") { const o = p.get("order"); sql = `select ${sel} from ${id(a)}${w}${o ? " order by " + o.split(",").map((x) => { const [c, d] = x.split("."); return id(c) + (d === "desc" ? " desc" : ""); }).join(",") : ""} limit ${Number(p.get("limit") ?? 1000)} offset ${Number(p.get("offset") ?? 0)}`; }
    else if (req.method === "DELETE") sql = `delete from ${id(a)}${w}`;
    else {
      const filas = [cuerpo].flat(), ks = Object.keys(filas[0]); args.push(JSON.stringify(req.method === "POST" ? filas : filas[0])); const n = args.length;
      if (req.method === "POST") { const oc = p.get("on_conflict"), ignora = (req.headers.prefer ?? "").includes("ignore-duplicates"); sql = `insert into ${id(a)}(${ks.map(id)}) select ${ks.map(id)} from json_populate_recordset(null::${id(a)},$${n}::json)${oc && ignora ? ` on conflict(${oc}) do nothing` : oc ? ` on conflict(${oc}) do update set ${ks.map((k) => `${id(k)}=excluded.${id(k)}`)}` : ""}`; }
      else sql = `update ${id(a)} set ${ks.map((k) => `${id(k)}=(select ${id(k)} from json_populate_record(null::${id(a)},$${n}::json))`)}${w}`;
    }
    if (req.method !== "GET") { if (!quiere) { await db.query(sql, args); return fin(204); } sql += ` returning ${sel}`; }
    const r = await db.query(`with t as (${sql}) select row_to_json(t) j from t`, args);
    fin(200, r.rows.map((x) => x.j));
  } catch (e) { if (process.env.VER) console.error(req.method, req.url, e.message); fin(400, { message: e.message, code: e.code ?? "X" }); }
}
