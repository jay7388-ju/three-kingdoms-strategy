import { useBack } from '../app/native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { HELP, searchHelp, type HelpItem, type HelpSection, type HelpTopicId } from '../data/help';

/** 도움말: 주제별로 보거나 낱말로 찾는다. topic은 지금 화면에 맞는 첫 주제 */
export function HelpDialog({ topic, onClose, onTutorial }: { topic: HelpTopicId; onClose: () => void; onTutorial?: () => void }) {
  useBack(true, onClose);
  const [current, setCurrent] = useState(topic);
  const [query, setQuery] = useState('');
  const text = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => { text.current?.scrollTo(0, 0); }, [current, query]);

  const words = query.trim().split(/\s+/).filter(Boolean);
  const hits = searchHelp(query);
  const shown = HELP.find((t) => t.id === current)!;

  return (
    <div className="duel" onClick={onClose}>
      <div className="duel-box help-box" role="dialog" aria-modal="true" aria-label="도움말" onClick={(e) => e.stopPropagation()}>
        <div className="help-head">
          <h2>도움말</h2>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="찾기: 병량, 화공, 충차…" aria-label="도움말에서 찾기" />
          <button className="end-turn" onClick={onClose}>닫기</button>
        </div>
        <div className="help-body">
          <nav className="help-topics" aria-label="주제">
            {HELP.map((t) => (
              <button key={t.id} aria-current={!words.length && t.id === current} onClick={() => { setCurrent(t.id); setQuery(''); }}>{t.name}</button>
            ))}
            {onTutorial && <button className="help-again" onClick={onTutorial}>처음 안내 다시 보기</button>}
          </nav>
          <div className="help-text" ref={text} tabIndex={0}>
            {!words.length ? shown.sections.map((s) => <Section key={s.h} s={s} />)
              : hits.length ? hits.map((h) => (
                <section key={h.topic.id + h.section.h}>
                  <h3><Mark text={h.section.h} words={words} /><small>{h.topic.name}</small></h3>
                  <Items items={h.items} words={words} />
                </section>
              )) : <p>「{query.trim()}」에 맞는 설명이 없어요. 더 짧은 낱말로 찾거나 주제에서 골라 보세요.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({ s }: { s: HelpSection }) {
  return (
    <section>
      <h3>{s.h}</h3>
      {s.steps && s.items && <ol>{s.items.map((x) => <li key={x.d}>{x.d}</li>)}</ol>}
      {!s.steps && s.items && <Items items={s.items} words={[]} />}
      {s.table && (
        <table>
          <thead><tr>{s.table.head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{s.table.rows.map((r) => <tr key={r.join()}>{r.map((c, i) => <td key={i} data-h={s.table!.head[i]}>{c}</td>)}</tr>)}</tbody>
        </table>
      )}
    </section>
  );
}

function Items({ items, words }: { items: HelpItem[]; words: string[] }) {
  if (items.some((x) => x.t)) {
    return <dl>{items.map((x) => [<dt key={`t${x.t}${x.d}`}><Mark text={x.t ?? ''} words={words} /></dt>, <dd key={`d${x.t}${x.d}`}><Mark text={x.d} words={words} /></dd>])}</dl>;
  }
  return <ul>{items.map((x) => <li key={x.d}><Mark text={x.d} words={words} /></li>)}</ul>;
}

/** 찾은 낱말에 색을 칠한다 */
function Mark({ text, words }: { text: string; words: string[] }): ReactNode {
  if (!words.length) return text;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return text.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}
