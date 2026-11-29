import React, { useEffect, useState } from 'react';
import '../css/splash.css';
import { useLang } from '../i18n/LanguageContext';

const SHOW_MS = 2600; // how long the splash stays before fading out
const FADE_MS = 600;

const SplashScreen = () => {
  const { t } = useLang();
  const [phase, setPhase] = useState('show'); // show -> fade -> done

  useEffect(() => {
    const toFade = setTimeout(() => setPhase('fade'), SHOW_MS);
    const toDone = setTimeout(() => setPhase('done'), SHOW_MS + FADE_MS);
    return () => {
      clearTimeout(toFade);
      clearTimeout(toDone);
    };
  }, []);

  useEffect(() => {
    // Stop the page behind from scrolling while the splash is visible.
    document.body.style.overflow = phase === 'done' ? '' : 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, [phase]);

  if (phase === 'done') return null;

  const skip = () => setPhase('fade');

  return (
    <div
      className={`splash ${phase === 'fade' ? 'splash--fade' : ''}`}
      onClick={skip}
      role="status"
      aria-label="Loading e-YojanaConnect"
    >
      <div className="splash__glow" />
      <div className="splash__content">
        <img
          className="splash__flag"
          src="https://i.postimg.cc/rFqtdScz/1200px-Flag-of-India-svg.png"
          alt=""
        />
        <h1 className="splash__name">
          <span className="b-orange">e-</span>
          <span className="splash__mid">Yojana</span>
          <span className="b-green">Connect</span>
        </h1>
        <p className="splash__tag">{t('splash.tagline')}</p>
        <div className="splash__bar"><span /></div>
      </div>
    </div>
  );
};

export default SplashScreen;
