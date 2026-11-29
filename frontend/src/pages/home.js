import React from 'react';
import { Link } from 'react-router-dom';
import '../css/home.css';
import Carousel from 'react-bootstrap/Carousel';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { useLang } from '../i18n/LanguageContext';

const steps = [
  { n: 1, img: 'https://i.postimg.cc/Tw10zjzh/image.png' },
  { n: 2, img: 'https://i.postimg.cc/HnywHTT7/image.png' },
  { n: 3, img: 'https://i.postimg.cc/KYC4bBjJ/8062190.png' },
];

const banners = [
  'https://i.postimg.cc/ZnMQNCw6/Bannercmst-scaled.jpg',
  'https://i.postimg.cc/RFfCT12k/Screenshot-2023-12-31-192327.png',
  'https://i.postimg.cc/d1KcwbSf/Screenshot-2023-12-31-192313.png',
];

const Home = () => {
  const { t } = useLang();
  return (
    <div>
      <Header />

      <section className="hero">
        <div className="hero__text">
          <span className="hero__tag">{t('home.tag')}</span>
          <h1>
            {t('home.h1a')} <em>{t('home.h1b')}</em>
          </h1>
          <p>{t('home.sub')}</p>
          <Link to="/apply" className="btn-primary-gov">
            {t('home.cta')}
          </Link>
        </div>
        <div className="hero__carousel">
          <Carousel indicators controls fade>
            {banners.map((src) => (
              <Carousel.Item key={src}>
                <img src={src} alt="Scheme banner" />
              </Carousel.Item>
            ))}
          </Carousel>
        </div>
      </section>

      <section className="how">
        <h2>{t('home.how')}</h2>
        <p className="how__sub">{t('home.howSub')}</p>
        <div className="how__grid">
          {steps.map((s) => (
            <div className="how__card" key={s.n}>
              <span className="how__num">{s.n}</span>
              <img src={s.img} alt={t(`home.s${s.n}.title`)} />
              <h3>{t(`home.s${s.n}.title`)}</h3>
              <p>{t(`home.s${s.n}.text`)}</p>
            </div>
          ))}
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default Home;
