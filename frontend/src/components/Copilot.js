import React, { useEffect, useRef, useState } from 'react';
import '../css/copilot.css';
import { useLang } from '../i18n/LanguageContext';

import { API_BASE } from '../config';
const API = `/chat`;
const SUGGESTION_KEYS = ['copilot.s1', 'copilot.s2', 'copilot.s3'];

// Turn plain URLs in a reply into clickable links.
const renderText = (text) =>
  text.split(/(https?:\/\/[^\s)]+)/g).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part}</a>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );

const Copilot = () => {
  const { t, lang } = useLang();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  // Only real conversation turns; the greeting is rendered separately so it follows the language.
  const [messages, setMessages] = useState([]);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, open]);

  const send = async (text) => {
    const content = (text ?? input).trim();
    if (!content || loading) return;
    const next = [...messages, { role: 'user', content }];
    setMessages(next);
    setInput('');
    setLoading(true);
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next.filter((m) => !m.error), lang }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Request failed');
      setMessages([...next, { role: 'assistant', content: data.reply }]);
    } catch (e) {
      setMessages([
        ...next,
        { role: 'assistant', content: e.message === 'Failed to fetch' ? t('copilot.offline') : e.message, error: true },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {open && (
        <div className="copilot" role="dialog" aria-label={t('copilot.title')}>
          <div className="copilot__head">
            <div>
              <strong>{t('copilot.title')}</strong>
              <span>{t('copilot.subtitle')}</span>
            </div>
            <button type="button" aria-label={t('copilot.close')} onClick={() => setOpen(false)}>&times;</button>
          </div>
          <div className="copilot__body">
            <div className="copilot__msg copilot__msg--assistant">{t('copilot.greeting')}</div>
            {messages.map((m, i) => (
              <div key={i} className={`copilot__msg copilot__msg--${m.role} ${m.error ? 'is-error' : ''}`}>
                {renderText(m.content)}
              </div>
            ))}
            {messages.length === 0 && (
              <div className="copilot__chips">
                {SUGGESTION_KEYS.map((k) => (
                  <button key={k} type="button" onClick={() => send(t(k))}>{t(k)}</button>
                ))}
              </div>
            )}
            {loading && <div className="copilot__msg copilot__msg--assistant copilot__typing"><span /><span /><span /></div>}
            <div ref={endRef} />
          </div>
          <form className="copilot__form" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t('copilot.placeholder')}
              maxLength={500}
              aria-label={t('copilot.placeholder')}
            />
            <button type="submit" disabled={loading || !input.trim()}>{t('copilot.send')}</button>
          </form>
        </div>
      )}
      <button
        type="button"
        className="copilot__fab"
        aria-label={open ? t('copilot.close') : t('copilot.open')}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? '\u00d7' : '\ud83d\udcac'}
      </button>
    </>
  );
};

export default Copilot;
