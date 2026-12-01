import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useExerciseMap, equipmentLabel } from '../exercises.js';
import { decodeWorkout, extractCode, importWorkout, shareUrl } from '../share.js';
import { Thumb } from '../components/ExerciseBrowser.jsx';

// No iPhone, o app instalado na tela de início e o Safari guardam dados separados.
const isStandalone = () => window.navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

/** /receber — cola a mensagem (ou abre o link) e salva o treino em "Treinos guardados". */
export default function ReceiveWorkout() {
  const nav = useNavigate();
  const exMap = useExerciseMap();
  const [params, setParams] = useSearchParams();
  const code = params.get('t');
  const [text, setText] = useState('');
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPreview(null); setError(null);
    if (!code) return;
    decodeWorkout(code).then(setPreview, e => setError(e.message));
  }, [code]);

  function applyText(t) {
    const c = extractCode(t);
    if (!c) { setError('Não encontrei um treino nesse texto. Copie a mensagem inteira que você recebeu.'); return; }
    setParams({ t: c }, { replace: true });
  }

  async function paste() {
    setError(null);
    try {
      const t = await navigator.clipboard.readText();
      setText(t);
      applyText(t);
    } catch {
      setError('Não consegui ler a área de transferência. Toque e segure no campo abaixo e escolha “Colar”.');
    }
  }

  async function save() {
    setSaving(true);
    try {
      const id = await importWorkout(preview);
      nav(`/treino/${id}`, { replace: true });
    } catch {
      setError('Não consegui salvar o treino. Tente de novo.');
      setSaving(false);
    }
  }

  async function copyLink() {
    await navigator.clipboard.writeText(shareUrl(code));
    setCopied(true);
  }

  const inBrowserOnIOS = code && isIOS() && !isStandalone();

  return (
    <>
      <header className="page-header">
        <button className="btn small ghost" onClick={() => nav('/')}>‹ Treinos</button>
        <h1 className="header-title">Receber treino</h1>
      </header>

      {!code && (
        <section className="card">
          <p className="receive-how">Peça para a pessoa tocar em <strong>⋯ → Compartilhar</strong> no treino dela. Quando a mensagem chegar, toque e segure nela, escolha <strong>Copiar</strong> e volte aqui.</p>
          <button className="btn primary block" onClick={paste}>📋 Colar treino recebido</button>
          <textarea className="note receive-text" rows={3} value={text} placeholder="…ou cole a mensagem aqui"
            onChange={e => { setText(e.target.value); setError(null); if (extractCode(e.target.value)) applyText(e.target.value); }} />
        </section>
      )}

      {error && <p className="error receive-error">{error}</p>}
      {error && code && <button className="btn block" onClick={() => { setText(''); setParams({}, { replace: true }); }}>Tentar com outra mensagem</button>}
      {code && !preview && !error && <p className="muted center">Lendo treino…</p>}

      {preview && (
        <>
          {inBrowserOnIOS && (
            <section className="card receive-warn">
              <strong>Você abriu o link no Safari.</strong>
              <p className="muted small">Se você usa o app Treino instalado na tela de início, o treino precisa ser recebido por lá: copie abaixo, abra o app e toque em <strong>Receber</strong>.</p>
              <button className="btn block" onClick={copyLink}>{copied ? '✓ Copiado — agora abra o app' : 'Copiar treino'}</button>
            </section>
          )}
          <section className="card">
            <div className="card-head"><h2>{preview.name}</h2><span className="muted small">{preview.items.length} {preview.items.length === 1 ? 'exercício' : 'exercícios'}</span></div>
            <ul className="ex-list receive-list">
              {preview.items.map((it, i) => {
                const e = exMap?.get(it.exerciseId);
                const c = preview.customs.find(x => x.k === it.exerciseId);
                return (
                  <li key={i}>
                    <div className="ex-row">
                      <Thumb e={e ?? { name: c?.n }} />
                      <div className="ex-meta">
                        <div className="ex-name">{e && !c ? e.name : c?.n ?? 'Exercício'}</div>
                        <div className="ex-sub">{it.sets} × {it.repMin === it.repMax ? it.repMin : `${it.repMin}–${it.repMax}`} reps
                          {c && ` · personalizado (${equipmentLabel(c.q)})`}{it.assisted && ' · com auxílio'}{it.g != null && ' · biset'}</div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            {preview.missing > 0 && <p className="muted small">{preview.missing} exercício(s) não existem nesta versão do app e ficaram de fora.</p>}
            <p className="muted small">Vai para <strong>Treinos guardados</strong>. Seu histórico e seus outros treinos não são alterados.</p>
          </section>
          <div className="add-bar">
            <button className="btn primary block" disabled={saving} onClick={save}>Salvar nos meus treinos</button>
          </div>
        </>
      )}
    </>
  );
}
