import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db.js';
import { newItem, updateItems } from './workouts.js';
import { addToSession, removeFromSession, replaceInSession, isFilled } from './sessions.js';

// uids adicionados nesta visita ao seletor (um segundo toque desfaz sem perguntar)
const addedNow = new Set();
export const resetPickSession = () => addedNow.clear();

/** Estado de "adicionar exercícios" a um treino: quantas vezes cada exercício está nele e a ação de tocar. */
export function useWorkoutPicker(workoutId) {
  const w = useLiveQuery(() => (workoutId ? db.workouts.get(workoutId) : undefined), [workoutId]);
  const picked = useMemo(() => {
    const m = new Map();
    for (const it of w?.items ?? []) m.set(it.exerciseId, (m.get(it.exerciseId) ?? 0) + 1);
    return m;
  }, [w]);

  async function onPick(e) {
    const existing = (w?.items ?? []).filter(it => it.exerciseId === e.id);
    if (!existing.length) {
      const it = newItem(e.id);
      addedNow.add(it.uid);
      return updateItems(workoutId, items => [...items, it]);
    }
    const undoable = existing.find(it => addedNow.has(it.uid));
    if (undoable) return updateItems(workoutId, items => items.filter(x => x.uid !== undoable.uid));
    if (confirm(`“${e.name}” já está no treino. Remover?`)) {
      return updateItems(workoutId, items => items.filter(x => x.exerciseId !== e.id));
    }
  }

  return { workout: w, picked, onPick, count: w?.items.length ?? 0 };
}

// ---- escolhendo exercícios durante uma sessão (adicionar ou trocar) ----
const addedInSession = new Map(); // exerciseId → uid adicionado nesta visita (segundo toque desfaz)
export const resetSessionPick = () => addedInSession.clear();

/**
 * swapUid definido → modo "trocar": tocar num exercício troca e a tela volta para a sessão (onPick retorna true).
 * Sem swapUid → modo "adicionar": tocar inclui na sessão; tocar de novo desfaz.
 */
export function useSessionPicker(sid, swapUid) {
  const s = useLiveQuery(() => (sid ? db.sessions.get(sid) : undefined), [sid]);
  const current = swapUid ? s?.exercises.find(e => e.uid === swapUid) : null;
  const picked = useMemo(() => {
    const m = new Map();
    if (swapUid) { if (current) m.set(current.exerciseId, 1); return m; }
    for (const e of s?.exercises ?? []) m.set(e.exerciseId, (m.get(e.exerciseId) ?? 0) + 1);
    return m;
  }, [s, swapUid, current]);

  async function onPick(e) {
    if (swapUid) {
      if (e.id === current?.exerciseId) return true;
      await replaceInSession(sid, swapUid, e.id);
      return true;
    }
    const undo = addedInSession.get(e.id);
    if (undo && s?.exercises.some(x => x.uid === undo && !x.sets.some(isFilled))) {
      addedInSession.delete(e.id);
      await removeFromSession(sid, undo);
      return false;
    }
    if (picked.get(e.id) && !confirm(`“${e.name}” já está no treino de hoje. Adicionar de novo?`)) return false;
    addedInSession.set(e.id, await addToSession(sid, e.id));
    return false;
  }

  return { session: s, current, picked, onPick, count: addedInSession.size };
}
