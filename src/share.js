import { db, newId, newCustomId } from './db.js';
import { loadBuiltin } from './exercises.js';
import { normalizeSupersets } from './workouts.js';

/*
 * Compartilhar treinos sem servidor: o treino inteiro vai codificado dentro de um link
 *   https://…/treino/#/receber?t=<código>
 * Código = JSON compacto → UTF-8 → base64url. Formato (v: 1):
 *   { v, n: nome, i: [{ e: exerciseId, s, a: repMin, b: repMax, c: increment, g?: nº do biset, h?: 1 (auxílio) }],
 *     x?: [{ k: id, n: nome, q: equipamento, m: [músculos] }] }   ← exercícios personalizados usados no treino
 * Histórico, notas e cargas NÃO vão junto.
 */

const toB64Url = str => {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64Url = code => {
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, ch => ch.charCodeAt(0)));
};

export async function encodeWorkout(w) {
  const groups = new Map();
  const customIds = [...new Set(w.items.map(it => it.exerciseId).filter(id => id.startsWith('custom-')))];
  const customs = (await db.customExercises.bulkGet(customIds)).filter(Boolean);
  const data = {
    v: 1,
    n: w.name || 'Treino',
    i: w.items.map(it => ({
      e: it.exerciseId, s: it.sets, a: it.repMin, b: it.repMax, c: it.increment,
      ...(it.superset ? { g: groups.get(it.superset) ?? (groups.set(it.superset, groups.size + 1), groups.size) } : {}),
      ...(it.assisted ? { h: 1 } : {}),
    })),
    ...(customs.length ? { x: customs.map(c => ({ k: c.id, n: c.name, q: c.equipment, m: c.primary })) } : {}),
  };
  return toB64Url(JSON.stringify(data));
}

export const shareUrl = code => `${location.origin}${location.pathname}#/receber?t=${code}`;

/** Acha o código num texto qualquer (mensagem inteira colada, link ou só o código). */
export function extractCode(text) {
  const t = (text ?? '').trim();
  const m = t.match(/[?&]t=([A-Za-z0-9_-]+)/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{20,}$/.test(t) ? t : null;
}

const num = (v, min, max, dflt) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : dflt);

/** Lê e valida o código. Retorna { name, items, customs, missing } ou lança erro com mensagem amigável. */
export async function decodeWorkout(code) {
  let data;
  try { data = JSON.parse(fromB64Url(code)); } catch { throw new Error('Não consegui ler esse treino. Confira se copiou a mensagem inteira.'); }
  if (data?.v !== 1 || !Array.isArray(data.i)) throw new Error('Esse link não é de um treino deste app (ou é de uma versão mais nova).');
  const builtin = new Set((await loadBuiltin()).map(e => e.id));
  const customs = Array.isArray(data.x) ? data.x.filter(c => c && typeof c.k === 'string' && typeof c.n === 'string').slice(0, 50) : [];
  const customKeys = new Set(customs.map(c => c.k));
  const items = []; let missing = 0;
  for (const r of data.i.slice(0, 60)) {
    if (!r || typeof r.e !== 'string' || !(builtin.has(r.e) || customKeys.has(r.e))) { missing++; continue; }
    const repMin = num(r.a, 1, 100, 8);
    items.push({
      exerciseId: r.e, sets: num(r.s, 1, 20, 3), repMin, repMax: Math.max(repMin, num(r.b, 1, 100, 12)), increment: num(r.c, 0, 50, 2.5),
      ...(Number.isInteger(r.g) ? { g: r.g } : {}), ...(r.h ? { assisted: true } : {}),
    });
  }
  if (!items.length) throw new Error('Esse treino não tem exercícios que eu reconheça.');
  return { name: String(data.n || 'Treino').slice(0, 60), items, customs, missing };
}

/** Salva o treino recebido em "Treinos guardados". Exercícios personalizados são criados (ou reaproveitados, se já existir um igual). */
export async function importWorkout({ name, items, customs }) {
  return db.transaction('rw', db.workouts, db.customExercises, async () => {
    const idMap = new Map();
    const mine = await db.customExercises.toArray();
    const norm = s => String(s ?? '').trim().toLowerCase();
    for (const c of customs) {
      if (!items.some(it => it.exerciseId === c.k)) continue;
      const same = mine.find(m => norm(m.name) === norm(c.n) && m.equipment === c.q);
      if (same) { idMap.set(c.k, same.id); continue; }
      const now = Date.now();
      const id = newCustomId();
      await db.customExercises.add({
        id, name: c.n.slice(0, 80), equipment: typeof c.q === 'string' ? c.q : 'other',
        primary: Array.isArray(c.m) ? c.m.filter(x => typeof x === 'string').slice(0, 3) : [], createdAt: now, updatedAt: now,
      });
      idMap.set(c.k, id);
    }
    const ss = new Map();
    const wItems = normalizeSupersets(items.map(({ g, ...it }) => ({
      uid: newId('i'), ...it, exerciseId: idMap.get(it.exerciseId) ?? it.exerciseId,
      ...(g != null ? { superset: ss.get(g) ?? (ss.set(g, newId('ss')), ss.get(g)) } : {}),
    })));
    const last = await db.workouts.orderBy('order').last();
    const names = new Set((await db.workouts.toArray()).map(w => w.name));
    let finalName = name;
    for (let k = 2; names.has(finalName); k++) finalName = `${name} (${k})`;
    const now = Date.now();
    const id = newId('w');
    await db.workouts.add({ id, name: finalName, order: (last?.order ?? 0) + 1, items: wItems, archived: true, createdAt: now, updatedAt: now });
    return id;
  });
}

/** Abre a tela de compartilhar do celular (ou copia, se não houver). Retorna 'shared' | 'copied' | 'cancelled'. */
export async function shareWorkout(w) {
  const url = shareUrl(await encodeWorkout(w));
  const n = w.items.length;
  const text = `🏋️ Treino “${w.name || 'Treino'}” (${n} ${n === 1 ? 'exercício' : 'exercícios'})\n\n`
    + 'Para receber: copie esta mensagem inteira, abra o app Treino e toque em “Receber”.\n\n' + url;
  if (navigator.share) {
    try { await navigator.share({ text }); return 'shared'; } catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}
