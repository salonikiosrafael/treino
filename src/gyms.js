import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSetting, setSetting } from './db.js';
import { updateSession } from './sessions.js';

/*
 * Academias. A sessão guarda `gym` = índice na lista de academias (0 = principal) — campo opcional, sem índice
 * no banco: sessões antigas não têm e contam como a principal.
 * A lista fica em settings 'gyms' como [{ name, hidden? }]. Uma academia "removida" só fica oculta (hidden),
 * para os índices das sessões antigas continuarem apontando para o nome certo.
 * (Versão anterior guardava ['Principal', 'Secundária'] — lido normalmente por normalizeGyms.)
 * Só máquina, polia e Smith têm o histórico separado por academia (os pesos variam de um lugar para outro);
 * barra, halteres, peso corporal etc. usam um histórico só.
 */

export const DEFAULT_GYMS = [{ name: 'Principal' }, { name: 'Secundária' }];

export function normalizeGyms(raw) {
  const list = Array.isArray(raw) && raw.length ? raw : DEFAULT_GYMS;
  const out = list.map((g, i) => (typeof g === 'string' ? { name: g } : { name: g?.name || `Academia ${i + 1}`, ...(g?.hidden ? { hidden: true } : {}) }));
  if (out.every(g => g.hidden)) out[0] = { name: out[0].name };
  return out;
}

export const gymOf = s => (Number.isInteger(s?.gym) && s.gym >= 0 ? s.gym : 0);
export const gymName = (gyms, g) => gyms[g]?.name ?? 'Academia';

export function useGyms() {
  const raw = useLiveQuery(() => getSetting('gyms', null), []);
  return normalizeGyms(raw);
}

export const saveGyms = gyms => setSetting('gyms', normalizeGyms(gyms));

/** Troca a academia de uma sessão (em andamento ou do histórico). */
export async function setSessionGym(sid, gym, { remember = false } = {}) {
  await updateSession(sid, s => ({ ...s, gym }));
  if (remember) await setSetting('lastGym', gym);
}

/** Academia que uma nova sessão vai usar: a última escolhida, se ainda estiver ativa; senão a primeira ativa. */
export async function defaultGym() {
  const gyms = normalizeGyms(await getSetting('gyms', null));
  const last = await getSetting('lastGym', 0);
  if (Number.isInteger(last) && gyms[last] && !gyms[last].hidden) return last;
  return Math.max(0, gyms.findIndex(g => !g.hidden));
}

/** Exercícios cujas cargas mudam de academia para academia. */
export const splitsByGym = e =>
  !!e && (e.equipment === 'machine' || e.equipment === 'cable' || /smith/i.test(`${e.name} ${e.nameEn ?? ''}`));

