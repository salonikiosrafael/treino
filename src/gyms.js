import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSetting, setSetting } from './db.js';
import { updateSession } from './sessions.js';

/*
 * Duas academias. A sessão guarda `gym` (0 = principal, 1 = secundária) — campo opcional, sem índice:
 * sessões antigas não têm e contam como principal.
 * Só máquina, polia e Smith têm o histórico separado por academia (os pesos variam de um lugar para outro);
 * barra, halteres, peso corporal etc. usam um histórico só.
 */

export const DEFAULT_GYMS = ['Principal', 'Secundária'];

export const gymOf = s => (s?.gym === 1 ? 1 : 0);

export function useGyms() {
  return useLiveQuery(() => getSetting('gyms', DEFAULT_GYMS), []) ?? DEFAULT_GYMS;
}
export const getGyms = () => getSetting('gyms', DEFAULT_GYMS);

export function saveGymNames(names) {
  return setSetting('gyms', names.map((n, i) => (n ?? '').trim().slice(0, 30) || DEFAULT_GYMS[i]));
}

/** Academia que a próxima sessão vai usar: a última escolhida. */
export const lastGym = async () => ((await getSetting('lastGym', 0)) === 1 ? 1 : 0);

/** Troca a academia de uma sessão (em andamento ou do histórico). */
export async function setSessionGym(sid, gym, { remember = false } = {}) {
  await updateSession(sid, s => ({ ...s, gym }));
  if (remember) await setSetting('lastGym', gym);
}

/** Exercícios cujas cargas mudam de academia para academia. */
export const splitsByGym = e =>
  !!e && (e.equipment === 'machine' || e.equipment === 'cable' || /smith/i.test(`${e.name} ${e.nameEn ?? ''}`));
