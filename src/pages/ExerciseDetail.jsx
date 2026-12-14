import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAllExercises, equipmentLabel, muscleLabel, imageUrl, variationSort } from '../exercises.js';
import { Thumb } from '../components/ExerciseBrowser.jsx';
import { exerciseHistory } from '../progression.js';
import { fmtSets, relativeDay, fmtKg } from '../format.js';
import { useWorkoutPicker, useSessionPicker } from '../picker.js';
import { splitsByGym, useGyms, gymName } from '../gyms.js';

const ProgressCharts = lazy(() => import('../components/ProgressCharts.jsx'));
const ASSISTED_METRICS = [{ key: 'maxKg', title: 'Auxílio usado (menor = melhor)', unit: 'kg', lowerIsBetter: true }];

export default function ExerciseDetail() {
  // /exercicio/:id (biblioteca) ou /treino/:id/adicionar/ex/:exId (escolhendo para um treino)
  // ou /sessao/:sid/adicionar/ex/:exId e /sessao/:sid/trocar/:uid/ex/:exId (durante uma sessão)
  const { id: rawId, exId, sid, uid } = useParams();
  const id = exId ?? rawId;
  const workoutId = exId && !sid ? rawId : null;
  const pick = useWorkoutPicker(workoutId);
  const spick = useSessionPicker(sid, uid);
  const pickBase = sid ? (uid ? `/sessao/${sid}/trocar/${uid}` : `/sessao/${sid}/adicionar`) : workoutId ? `/treino/${workoutId}/adicionar` : null;
  const nav = useNavigate();
  const loc = useLocation();
  const all = useAllExercises();
  const e = all?.find(x => x.id === id);
  const history = useLiveQuery(() => exerciseHistory(id), [id]);
  const variations = useMemo(
    () => (all && e ? all.filter(x => x.group === e.group && x.id !== e.id).sort(variationSort) : []),
    [all, e],
  );

  if (!all) return null;
  if (!e) return <><BackHeader nav={nav} /><p className="empty">Exercício não encontrado.</p></>;

  return (
    <>
      <BackHeader nav={nav} right={e.custom && <Link className="btn small ghost" to={`/biblioteca/editar/${e.id}`}>Editar</Link>} />
      <AnimatedImages images={e.images} name={e.name} />
      <h1 className="detail-title">{e.name}</h1>
      {e.nameEn && <p className="muted small detail-en">{e.nameEn}</p>}

      <section className="card facts-card">
        <div className="fact"><span className="fact-l">Equipamento</span><span className="fact-chip eq">{equipmentLabel(e.equipment)}</span></div>
        <div className="fact"><span className="fact-l">Principais</span>
          <span className="chips-wrap">{e.primary.length ? e.primary.map(m => <span key={m} className="fact-chip main">{muscleLabel(m)}</span>) : '—'}</span></div>
        {e.secondary.length > 0 && <div className="fact"><span className="fact-l">Secundários</span>
          <span className="chips-wrap">{e.secondary.map(m => <span key={m} className="fact-chip">{muscleLabel(m)}</span>)}</span></div>}
      </section>

      <Progress history={history} split={splitsByGym(e)} />

      {e.instructions.length > 0 && (
        <section className="card">
          <h2>Execução <span className="muted small">(em inglês)</span></h2>
          <ol className="steps" lang="en">{e.instructions.map((s, i) => <li key={i}>{s}</li>)}</ol>
        </section>
      )}

      {variations.length > 0 && (
        <section>
          <h2 className="section-title">Variações — {e.group}</h2>
          <ul className="ex-list">
            {variations.map(v => (
              <li key={v.id}>
                <Link className="ex-row" replace state={loc.state}
                  to={pickBase ? `${pickBase}/ex/${encodeURIComponent(v.id)}` : `/exercicio/${encodeURIComponent(v.id)}`}>
                  <Thumb e={v} />
                  <div className="ex-meta">
                    <div className="ex-name">{v.name}</div>
                    <div className="ex-sub">{equipmentLabel(v.equipment)}</div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {workoutId && pick.workout && <AddBar e={e} count={pick.picked.get(e.id) ?? 0} onPick={pick.onPick} nav={nav} />}
      {sid && spick.session && <SessionBar e={e} swap={!!uid} count={spick.picked.get(e.id) ?? 0} onPick={spick.onPick}
        back={() => nav(-((loc.state?.d ?? 1) + 1))} nav={nav} />}
    </>
  );
}

/** Barra fixa no rodapé ao escolher exercícios para um treino. */
function AddBar({ e, count, onPick, nav }) {
  return (
    <div className="add-bar">
      {count
        ? <><span className="add-bar-in">✓ Já está no treino</span>
            <button className="btn danger" onClick={() => onPick(e)}>Remover</button></>
        : <button className="btn primary block" onClick={async () => { await onPick(e); nav(-1); }}>+ Adicionar ao treino</button>}
    </div>
  );
}

/** Barra fixa ao escolher um exercício de dentro de uma sessão (incluir hoje / trocar). */
function SessionBar({ e, swap, count, onPick, back, nav }) {
  if (swap) {
    return (
      <div className="add-bar">
        {count
          ? <span className="add-bar-in">✓ É o exercício atual</span>
          : <button className="btn primary block" onClick={async () => { await onPick(e); back(); }}>⇄ Trocar por este (só hoje)</button>}
      </div>
    );
  }
  return (
    <div className="add-bar">
      {count
        ? <span className="add-bar-in">✓ Já está no treino de hoje</span>
        : <button className="btn primary block" onClick={async () => { await onPick(e); nav(-1); }}>+ Adicionar ao treino de hoje</button>}
    </div>
  );
}

function BackHeader({ nav, right }) {
  return (
    <header className="page-header">
      <button className="btn small ghost" onClick={() => nav(-1)}>‹ Voltar</button>
      <span style={{ flex: 1 }} />
      {right}
    </header>
  );
}

/** Alterna entre as imagens (posição inicial/final) a cada ~1s para simular o movimento. */
function AnimatedImages({ images, name }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    setI(0);
    if (images.length < 2) return;
    const t = setInterval(() => setI(n => (n + 1) % images.length), 1000);
    return () => clearInterval(t);
  }, [images]);
  if (!images.length) return <div className="hero hero-empty">{name.slice(0, 1)}</div>;
  return (
    <div className="hero">
      {images.map((src, n) => (
        <img key={src} src={imageUrl(src)} alt={n === 0 ? name : ''} className={n === i ? 'on' : ''} />
      ))}
    </div>
  );
}

function Progress({ history, split }) {
  const gyms = useGyms();
  if (!history) return null;
  if (!history.length) return <p className="muted small center progress-empty">Os gráficos de evolução aparecem depois da primeira sessão com este exercício.</p>;
  // sessões no gravitron (kg = ajuda) ficam separadas das normais: as escalas são opostas
  const normal = history.filter(h => !h.assisted);
  const assisted = history.filter(h => h.assisted);
  return (
    <>
      <h2 className="section-title">Progresso <span className="muted small">· {history.length} {history.length === 1 ? 'sessão' : 'sessões'}</span></h2>
      {normal.length > 0 && (split && new Set(normal.map(h => h.gym)).size > 1
        // máquina/polia/Smith feitos nas duas academias: um bloco para cada (as cargas não se comparam)
        ? [...new Set(normal.map(h => h.gym))].sort((a, b) => a - b).map(g => (
            <div key={g}>
              <h3 className="opt-title">📍 {gymName(gyms, g)}</h3>
              <ProgressBlock history={normal.filter(h => h.gym === g)} />
            </div>
          ))
        : <ProgressBlock history={normal} />)}
      {assisted.length > 0 && (
        <>
          {normal.length > 0 && <h3 className="opt-title">Com auxílio (gravitron)</h3>}
          <ProgressBlock history={assisted} assisted />
        </>
      )}
    </>
  );
}

function ProgressBlock({ history, assisted = false }) {
  const last = history.at(-1);
  const best = k => Math.max(...history.map(h => h[k]));
  return (
    <>
      <div className="tiles">
        {assisted
          ? <div className="tile"><div className="tile-n">{fmtKg(Math.min(...history.map(h => h.maxKg)))}<small> kg</small></div><div className="tile-l">Menor auxílio</div></div>
          : <>
              <div className="tile"><div className="tile-n">{fmtKg(best('maxKg'))}<small> kg</small></div><div className="tile-l">Recorde de carga</div></div>
              <div className="tile"><div className="tile-n">{fmtKg(Math.round(best('e1rm')))}<small> kg</small></div><div className="tile-l">1RM estimado</div></div>
            </>}
        <div className="tile"><div className="tile-n">{history.length}</div><div className="tile-l">{history.length === 1 ? 'sessão' : 'sessões'}{assisted ? ' c/ auxílio' : ''}</div></div>
      </div>
      <p className="muted small progress-last">Última vez{assisted ? ' com auxílio' : ''} ({relativeDay(last.date)}): {fmtSets(last.sets)}</p>
      {history.length < 2
        ? <p className="muted small progress-empty">Com 2 sessões ou mais, os gráficos aparecem aqui.</p>
        : <Suspense fallback={<p className="muted small">Carregando gráficos…</p>}><ProgressCharts history={history} metrics={assisted ? ASSISTED_METRICS : undefined} /></Suspense>}
    </>
  );
}
