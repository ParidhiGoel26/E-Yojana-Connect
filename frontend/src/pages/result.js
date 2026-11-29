import React from 'react';
import { useLocation, Link } from 'react-router-dom';
import '../css/result.css';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { useLang } from '../i18n/LanguageContext';

const inr = (n) => Number(n).toLocaleString('en-IN');

const SchemeCard = ({ scheme, best }) => {
  const { t, lang } = useLang();
  const hi = lang === 'hi';
  // Hindi text comes from the server when available; otherwise fall back to English.
  const pick = (en, hiText) => (hi && hiText ? hiText : en);

  const reasonText = (r) => {
    if (r.key === 'why.gender') return t(`why.gender.${r.gender}`);
    return t(r.key, {
      age: r.age, min: r.min, max: r.max,
      income: r.income != null ? inr(r.income) : '', limit: r.limit != null ? inr(r.limit) : '',
      caste: r.caste,
    });
  };
  const docs = scheme.customDocuments && scheme.customDocuments.length
    ? scheme.customDocuments
    : (scheme.documents || []).map((k) => t(k));

  return (
    <div className={`scheme-card ${best ? 'scheme-card--best' : ''}`}>
      {best && <span className="scheme-card__badge">{t('result.badge')}</span>}
      <span className="scheme-card__ministry">{pick(scheme.schemeMinistry, scheme.schemeMinistryHi)}</span>
      <h3>{pick(scheme.schemeName, scheme.schemeNameHi)}</h3>
      {scheme.verifyStatus === 'confirmed' && <span className="scheme-card__verified">&#10003; {t('result.verified')}</span>}
      <p className="scheme-card__benefits">{pick(scheme.schemeBefinits, scheme.schemeBefinitsHi)}</p>
      <p className="scheme-card__who">
        <strong>{t('result.beneficiaries')}</strong> {pick(scheme.schemeBenificiaries, scheme.schemeBenificiariesHi)}
      </p>

      {scheme.whyMatched && scheme.whyMatched.length > 0 && (
        <details className="scheme-card__details" open={best}>
          <summary>{t('result.why')}</summary>
          <ul>
            {scheme.whyMatched.map((r, i) => <li key={i}>&#10003; {reasonText(r)}</li>)}
          </ul>
        </details>
      )}
      {docs.length > 0 && (
        <details className="scheme-card__details" open={best}>
          <summary>{t('result.docs')}</summary>
          <ul>
            {docs.map((d, i) => <li key={i}>&#128196; {d}</li>)}
          </ul>
          <p className="scheme-card__note">{t('result.docsNote')}</p>
        </details>
      )}

      <a
        className="btn-primary-gov scheme-card__apply"
        href={scheme.schemeLink || 'https://www.myscheme.gov.in/'}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t('result.apply')}
      </a>
    </div>
  );
};

const ResultPage = () => {
  const location = useLocation();
  const { t } = useLang();
  const result = location.state?.result;
  const hasResult = result && result.matchingSchemes && result.bestMatchingScheme;

  const others = hasResult
    ? result.matchingSchemes.filter((s) => s.schemeName !== result.bestMatchingScheme.schemeName)
    : [];

  return (
    <div id="result">
      <Header />
      <main className="result-page">
        {hasResult ? (
          <>
            <h2 className="result-page__title">{t('result.best')}</h2>
            <SchemeCard scheme={result.bestMatchingScheme} best />

            {others.length > 0 && (
              <>
                <h2 className="result-page__title">{t('result.others')}</h2>
                <div className="result-page__grid">
                  {others.map((s, i) => (
                    <SchemeCard scheme={s} key={i} />
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <div className="result-empty">
            <h2>{t('result.emptyTitle')}</h2>
            <p>{t('result.emptyText')}</p>
            <Link to="/apply" className="btn-primary-gov">
              {t('result.retry')}
            </Link>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
};

export default ResultPage;
