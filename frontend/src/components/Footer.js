import React from 'react';
import { Link } from 'react-router-dom';
import { FaFacebook, FaInstagram, FaSquareTwitter, FaYoutube, FaWhatsapp } from 'react-icons/fa6';
import '../css/layout.css';
import { useLang } from '../i18n/LanguageContext';

const Footer = () => {
  const { t } = useLang();
  return (
    <footer className="site-footer">
      <div className="site-footer__grid">
        <div>
          <h4>e-YojanaConnect</h4>
          <p>{t('footer.tagline')}</p>
          <div className="site-footer__social">
            <FaFacebook />
            <FaInstagram />
            <FaSquareTwitter />
            <FaYoutube />
            <FaWhatsapp />
          </div>
        </div>
        <div>
          <h4>{t('footer.contact')}</h4>
          <p>{t('footer.address')}</p>
          <p>+91 9076858490</p>
          <p>{t('footer.hours')}</p>
        </div>
        <div>
          <h4>{t('footer.links')}</h4>
          <Link to="/">{t('nav.home')}</Link>
          <Link to="/about">{t('footer.about')}</Link>
          <Link to="/contact">{t('footer.contactUs')}</Link>
          <Link to="/faq">{t('nav.faq')}</Link>
          <Link to="/apply">{t('footer.find')}</Link>
        </div>
      </div>
      <div className="site-footer__copy">{t('footer.copy')}</div>
    </footer>
  );
};

export default Footer;
