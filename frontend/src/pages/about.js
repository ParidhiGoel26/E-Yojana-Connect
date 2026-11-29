import React from 'react';
import '../css/about.css';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { useLang } from '../i18n/LanguageContext';

const About = () => {
  const { t } = useLang();
  return (
    <div>
      <Header />
      <div className="about">
        <div className="inner-section">
          <h1>{t('about.title')}</h1>
          <p className="text">
            {t('about.p1')}
            <br />
            {t('about.p2')}
          </p>
        </div>
      </div>
      <Footer />
    </div>
  );
};

export default About;
