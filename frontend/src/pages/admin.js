import React, { useCallback, useEffect, useState } from 'react';
import '../css/admin.css';
import Header from '../components/Header';

import { API_BASE } from '../config';
const API = API_BASE;
const TOKEN_KEY = 'yojana_admin_token';
const NO_LIMIT = 100000000;

const EMPTY = {
  scheme_Name: '', Ministry: '', Benefits: '', Beneficiaries: '', Income: NO_LIMIT, Min_age: 0, Max_age: 100,
  Gender: 'both', Caste: 'general', Minority_Group: 'no', Physically_Challenged: 'no',
  apply_url: '', documents: '', status: 'active',
};

async function call(path, { method = 'GET', body } = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/admin/login') {
    localStorage.removeItem(TOKEN_KEY);
    const e = new Error('Session expired. Please log in again.');
    e.logout = true;
    throw e;
  }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

/* ---------------- Login ---------------- */
const Login = ({ onDone }) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { token } = await call('/admin/login', { method: 'POST', body: { password } });
      localStorage.setItem(TOKEN_KEY, token);
      onDone();
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? 'Cannot reach the server.' : err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-login">
      <form onSubmit={submit}>
        <h2>&#128274; Admin Login</h2>
        <p>Sign in to manage schemes.</p>
        <input
          type="password"
          placeholder="Admin password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
        />
        {error && <div className="admin-error">{error}</div>}
        <button className="btn-primary-gov" disabled={busy || !password}>{busy ? 'Checking...' : 'Log in'}</button>
      </form>
    </div>
  );
};

/* ---------------- Verification badge ---------------- */
const VerifyBadge = ({ s }) => {
  let info = null;
  try { info = s.verify_note ? JSON.parse(s.verify_note) : null; } catch { info = { note: s.verify_note }; }
  const label = { confirmed: 'Verified', conflict: 'Differs from site', unverifiable: 'Could not verify' }[s.verify_status] || 'Not checked';
  const cls = s.verify_status || 'none';
  return (
    <details className={`vbadge vbadge--${cls}`}>
      <summary>{label}</summary>
      <div className="vbadge__body">
        {info?.note && <p>{info.note}</p>}
        {info?.conflicts?.length > 0 && (
          <ul>
            {info.conflicts.map((c, i) => (
              <li key={i}><strong>{c.field}</strong>: ours <em>{String(c.ours)}</em> / site <em>{String(c.page)}</em></li>
            ))}
          </ul>
        )}
        {info?.confirmed_fields?.length > 0 && <p>Confirmed: {info.confirmed_fields.join(', ')}</p>}
        {info?.source && <p><a href={info.source} target="_blank" rel="noopener noreferrer">Open source page</a></p>}
        {s.verified_at && <p className="muted">Checked {new Date(s.verified_at).toLocaleString()}</p>}
      </div>
    </details>
  );
};

/* ---------------- Edit form ---------------- */
const SchemeForm = ({ initial, onCancel, onSaved, onError }) => {
  const [f, setF] = useState({ ...EMPTY, ...initial, documents: initial.documents || '', apply_url: initial.apply_url || '' });
  const [busy, setBusy] = useState(false);
  const isNew = !initial.id;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { ...f, Income: Number(f.Income), Min_age: Number(f.Min_age), Max_age: Number(f.Max_age) };
      if (isNew) await call('/admin/schemes', { method: 'POST', body });
      else await call(`/admin/schemes/${initial.id}`, { method: 'PUT', body });
      onSaved();
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  };

  const text = (k, label, props = {}) => (
    <label className="admin-field">
      <span>{label}</span>
      <input value={f[k]} onChange={set(k)} {...props} />
    </label>
  );
  const select = (k, label, options) => (
    <label className="admin-field">
      <span>{label}</span>
      <select value={f[k]} onChange={set(k)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );

  return (
    <div className="admin-modal" onClick={onCancel}>
      <form className="admin-modal__box" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <h3>{isNew ? 'Add a scheme' : 'Edit scheme'}</h3>
        <div className="admin-grid">
          {text('scheme_Name', 'Scheme name', { required: true })}
          {text('Ministry', 'Ministry / department', { required: true })}
          <label className="admin-field admin-field--wide">
            <span>Benefits</span>
            <textarea rows="2" value={f.Benefits} onChange={set('Benefits')} required />
          </label>
          <label className="admin-field admin-field--wide">
            <span>Who it is for (beneficiaries)</span>
            <textarea rows="2" value={f.Beneficiaries} onChange={set('Beneficiaries')} required />
          </label>
          {text('Min_age', 'Minimum age', { type: 'number', min: 0, max: 120 })}
          {text('Max_age', 'Maximum age', { type: 'number', min: 0, max: 120 })}
          {text('Income', 'Max annual income (Rs). 100000000 = no limit', { type: 'number', min: 0 })}
          {select('Gender', 'Gender', [['both', 'Everyone'], ['male', 'Male only'], ['female', 'Female only']])}
          {select('Caste', 'Category', [['general', 'Open to all'], ['sc', 'SC only'], ['st', 'ST only'], ['obc', 'OBC only']])}
          {select('Minority_Group', 'Requires minority community', [['no', 'No'], ['yes', 'Yes']])}
          {select('Physically_Challenged', 'Requires disability', [['no', 'No'], ['yes', 'Yes']])}
          {select('status', 'Status', [['active', 'Active (shown to users)'], ['needs_review', 'Needs review (hidden)'], ['inactive', 'Inactive (hidden)']])}
          <label className="admin-field admin-field--wide">
            <span>Official / apply link</span>
            <input type="url" placeholder="https://..." value={f.apply_url} onChange={set('apply_url')} />
          </label>
          <label className="admin-field admin-field--wide">
            <span>Documents list (optional, one per line). Leave empty to use the automatic list.</span>
            <textarea rows="3" value={f.documents} onChange={set('documents')} />
          </label>
        </div>
        <p className="muted">Saving locks this scheme: the nightly spreadsheet and AI updates will not overwrite your edits. Hindi text is regenerated automatically.</p>
        <div className="admin-modal__actions">
          <button type="button" className="admin-btn" onClick={onCancel}>Cancel</button>
          <button className="btn-primary-gov admin-save" disabled={busy}>{busy ? 'Saving...' : 'Save'}</button>
        </div>
      </form>
    </div>
  );
};

/* ---------------- Dashboard ---------------- */
const Dashboard = ({ onLogout }) => {
  const [schemes, setSchemes] = useState([]);
  const [tab, setTab] = useState('all');
  const [editing, setEditing] = useState(null);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [status, setStatus] = useState({ running: false, log: [] });
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState(null);

  const fail = useCallback((err) => {
    if (err.logout) { onLogout(); return; }
    setMsg({ type: 'error', text: err.message === 'Failed to fetch' ? 'Cannot reach the server.' : err.message });
  }, [onLogout]);

  const load = useCallback(async () => {
    try {
      const [s, st] = await Promise.all([call('/admin/schemes'), call('/admin/status')]);
      setSchemes(s.schemes);
      setStatus(st);
    } catch (err) { fail(err); }
  }, [fail]);

  useEffect(() => { load(); }, [load]);

  const flash = (text, type = 'ok') => setMsg({ type, text });
  const run = async (id, fn, okText) => {
    setBusyId(id);
    try { await fn(); flash(okText); await load(); } catch (err) { fail(err); } finally { setBusyId(null); }
  };

  const review = schemes.filter((s) => s.status === 'needs_review');
  const shown = schemes
    .filter((s) => (tab === 'review' ? s.status === 'needs_review' : true))
    .filter((s) => !query || s.scheme_Name.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="admin">
      <div className="admin-top">
        <div>
          <h2>Admin Panel</h2>
          <p className="muted">{schemes.length} schemes &middot; {schemes.filter((s) => s.status === 'active').length} active &middot; {review.length} need review</p>
        </div>
        <div className="admin-top__actions">
          <button className="btn-primary-gov admin-add" onClick={() => setEditing({})}>+ Add scheme</button>
          <button className="admin-btn" disabled={status.running}
            onClick={() => run('update', () => call('/admin/run-update', { method: 'POST' }), 'Update started. Check the log below in a minute.')}>
            {status.running ? 'Update running...' : 'Run update now'}
          </button>
          <button className="admin-btn" onClick={() => { localStorage.removeItem(TOKEN_KEY); onLogout(); }}>Log out</button>
        </div>
      </div>

      {msg.text && <div className={`admin-msg admin-msg--${msg.type}`} onClick={() => setMsg({ type: '', text: '' })}>{msg.text}</div>}

      <div className="admin-tabs">
        <button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>All schemes ({schemes.length})</button>
        <button className={tab === 'review' ? 'on' : ''} onClick={() => setTab('review')}>Needs review ({review.length})</button>
        <input placeholder="Search by name..." value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr><th>Scheme</th><th>Status</th><th>Official site check</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan="4" className="muted">Nothing here.</td></tr>}
            {shown.map((s) => (
              <tr key={s.id}>
                <td>
                  <strong>{s.scheme_Name}</strong>
                  <div className="muted">{s.Ministry}</div>
                  {s.status === 'needs_review' && s.review_note && <div className="admin-note">Why: {s.review_note}</div>}
                </td>
                <td><span className={`pill pill--${s.status}`}>{s.status.replace('_', ' ')}</span></td>
                <td><VerifyBadge s={s} /></td>
                <td className="admin-actions">
                  {s.status !== 'active' && (
                    <button className="admin-btn admin-btn--ok" disabled={busyId === s.id}
                      onClick={() => run(s.id, () => call(`/admin/schemes/${s.id}/status`, { method: 'POST', body: { status: 'active' } }), 'Scheme approved and now visible to users.')}>Approve</button>
                  )}
                  {s.status === 'needs_review' && (
                    <button className="admin-btn" disabled={busyId === s.id}
                      onClick={() => run(s.id, () => call(`/admin/schemes/${s.id}/status`, { method: 'POST', body: { status: 'inactive' } }), 'Scheme rejected (hidden).')}>Reject</button>
                  )}
                  {s.status === 'active' && (
                    <button className="admin-btn" disabled={busyId === s.id}
                      onClick={() => run(s.id, () => call(`/admin/schemes/${s.id}/status`, { method: 'POST', body: { status: 'inactive' } }), 'Scheme hidden from users.')}>Hide</button>
                  )}
                  <button className="admin-btn" onClick={() => setEditing(s)}>Edit</button>
                  <button className="admin-btn" disabled={busyId === s.id}
                    onClick={() => run(s.id, () => call(`/admin/schemes/${s.id}/verify`, { method: 'POST' }), 'Checked against the official site.')}>
                    {busyId === s.id ? 'Working...' : 'Verify'}
                  </button>
                  <button className="admin-btn admin-btn--danger" disabled={busyId === s.id}
                    onClick={() => { if (window.confirm(`Delete "${s.scheme_Name}" permanently?`)) run(s.id, () => call(`/admin/schemes/${s.id}`, { method: 'DELETE' }), 'Scheme deleted.'); }}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="admin-sub">Recent update runs</h3>
      <div className="admin-table-wrap">
        <table className="admin-table admin-table--small">
          <thead><tr><th>When</th><th>Job</th><th>Added</th><th>Updated</th><th>Details</th></tr></thead>
          <tbody>
            {status.log.map((l, i) => (
              <tr key={i}>
                <td>{new Date(l.run_at).toLocaleString()}</td>
                <td>{l.status}</td><td>{l.inserted}</td><td>{l.updated}</td>
                <td className="muted">{l.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <SchemeForm
          initial={editing}
          onCancel={() => setEditing(null)}
          onError={fail}
          onSaved={() => { setEditing(null); flash('Scheme saved.'); load(); }}
        />
      )}
    </div>
  );
};

/* ---------------- Page ---------------- */
const Admin = () => {
  const [loggedIn, setLoggedIn] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) { setChecking(false); return; }
    call('/admin/check').then(() => setLoggedIn(true)).catch(() => localStorage.removeItem(TOKEN_KEY)).finally(() => setChecking(false));
  }, []);

  return (
    <div>
      <Header />
      {checking ? null : loggedIn
        ? <Dashboard onLogout={() => setLoggedIn(false)} />
        : <Login onDone={() => setLoggedIn(true)} />}
    </div>
  );
};

export default Admin;
