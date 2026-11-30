import { useEffect } from 'react';
import { useLocation, useNavigate, useNavigationType, useParams } from 'react-router-dom';
import { useSessionPicker, resetSessionPick } from '../picker.js';
import { useAllExercises } from '../exercises.js';
import ExerciseBrowser from '../components/ExerciseBrowser.jsx';

/**
 * Biblioteca aberta de dentro de uma sessão:
 *   /sessao/:sid/adicionar…        → incluir exercícios só no treino de hoje
 *   /sessao/:sid/trocar/:uid…      → trocar um exercício da sessão por qualquer outro
 */
export default function SessionPicker() {
  const { sid, uid, region } = useParams();
  const nav = useNavigate();
  const loc = useLocation();
  const navType = useNavigationType();
  const all = useAllExercises();
  const pick = useSessionPicker(sid, uid);

  useEffect(() => { if (!region && navType === 'PUSH') resetSessionPick(); }, []); // eslint-disable-line

  const back = () => nav(-((loc.state?.d ?? 0) + 1));
  const onPick = async e => { if (await pick.onPick(e)) back(); };

  if (pick.session === null || (uid && pick.session && !pick.current)) {
    return <p className="empty">Sessão não encontrada. <button className="btn small" onClick={back}>Voltar</button></p>;
  }
  const curName = uid && all?.find(x => x.id === pick.current?.exerciseId)?.name;

  return (
    <ExerciseBrowser
      base={uid ? `/sessao/${sid}/trocar/${uid}` : `/sessao/${sid}/adicionar`}
      title={uid ? 'Trocar' : 'Adicionar'}
      subtitle={uid ? (curName ? `No lugar de ${curName} — só neste treino` : null) : 'Só no treino de hoje'}
      mode="pick" swap={!!uid} onPick={onPick} picked={pick.picked}
      right={uid
        ? <button className="btn small ghost" onClick={back}>Cancelar</button>
        : <button className="btn small primary" onClick={back}>Concluir{pick.count ? ` (${pick.count})` : ''}</button>} />
  );
}
