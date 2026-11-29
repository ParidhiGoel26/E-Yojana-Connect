import React from 'react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import '../css/contact.css';
import { FaSearchLocation, FaMailBulk } from 'react-icons/fa';
import { FaPhone, FaClock } from 'react-icons/fa6';
import { useLang } from '../i18n/LanguageContext';

const Contact = () => {
  const { t } = useLang();
  const font = { fontFamily: 'Spartan,sans-serif' };
  return (
    <div id="contact">
      <Header />

      <section id="page-header" className="about-header">
        <h2 style={{ paddingTop: '50px' }}>#letsTalk</h2>
        <p>{t('contact.hero')}</p>
      </section>

      <section id="contact-details" className="section-p1">
        <div className="details">
          <span style={font}>{t('contact.touch')}</span>
          <h2>{t('contact.visit')}</h2>
          <h3 style={font}>{t('contact.office')}</h3>
          <div>
            <li>
              <FaSearchLocation style={{ marginRight: '10px' }} />
              <p style={font}>{t('contact.address')}</p>
            </li>
            <li>
              <FaMailBulk style={{ marginRight: '10px' }} />
              <p style={{ ...font, fontSize: '20px' }}>contact@gmail.com</p>
            </li>
            <li>
              <FaPhone style={{ marginRight: '10px' }} />
              <p style={{ ...font, fontSize: '20px' }}>9876543210</p>
            </li>
            <li>
              <FaClock style={{ marginRight: '10px' }} />
              <p style={{ ...font, fontSize: '20px' }}>{t('contact.hours')}</p>
            </li>
          </div>
        </div>
        <div className="map">
          <iframe
            title="Location map"
            src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3440.7111201098937!2d77.96464791386569!3d30.415936981748608!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3908d4890d7c1735%3A0x22d3ae324c238e3c!2sUPES!5e0!3m2!1sen!2sin!4v1675931301588!5m2!1sen!2sin"
            width="600"
            height="450"
            style={{ border: '0' }}
            allowFullScreen
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          ></iframe>
        </div>
      </section>

      <section className="form-details" style={{ border: '1px solid black' }}>
        <form style={{ marginLeft: '300px' }} action="" onSubmit={(e) => e.preventDefault()}>
          <span>{t('contact.leave')}</span>
          <h2>{t('contact.love')}</h2>
          <input type="text" placeholder={t('contact.name')} />
          <input type="text" placeholder={t('contact.email')} />
          <input type="text" placeholder={t('contact.subject')} />
          <textarea name="" id="" cols="30" rows="10" placeholder={t('contact.message')}></textarea>
          <button className="normal">{t('contact.submit')}</button>
        </form>
      </section>

      <Footer />
    </div>
  );
};

export default Contact;
