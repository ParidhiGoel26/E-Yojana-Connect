import React, { useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import '../css/layout.css';
import { useLang } from '../i18n/LanguageContext';

const links = [
  { to: '/', key: 'nav.home' },
  { to: '/about', key: 'nav.about' },
  { to: '/contact', key: 'nav.contact' },
  { to: '/faq', key: 'nav.faq' },
];

const Header = () => {
  const [open, setOpen] = useState(false);
  const { t, toggleLang } = useLang();
  const hasAdminToken = !!localStorage.getItem('yojana_admin_token');

  return (
    <header className="site-header">
      <div className="site-topbar">
        <Link to="/admin" className="site-topbar__admin">
          &#128274; {hasAdminToken ? t('admin.panel') : t('admin.login')}
        </Link>
      </div>
      <div className="site-header__inner">
        <Link to="/" className="site-brand" onClick={() => setOpen(false)}>
          <img
            className="site-brand__flag"
            src="https://i.postimg.cc/rFqtdScz/1200px-Flag-of-India-svg.png"
            alt="Flag of India"
          />
          <span className="site-brand__name">
            <span className="b-orange">e-</span>
            <span className="b-navy">Yojana</span>
            <span className="b-green">Connect</span>
          </span>
        </Link>

        <div className="site-header__logos">
          <img
            src="https://i.postimg.cc/P53f5DrG/1200px-Government-of-India-logo-svg.png"
            alt="Government of India"
          />
          <img src="https://i.postimg.cc/250Wmyg3/image.jpg" alt="Partner logo" />
        </div>

        <button
          type="button"
          className="site-nav__toggle"
          aria-label="Toggle navigation"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <span />
          <span />
          <span />
        </button>

        <nav className={`site-nav ${open ? 'is-open' : ''}`}>
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end
              className={({ isActive }) => `site-nav__link ${isActive ? 'active' : ''}`}
              onClick={() => setOpen(false)}
            >
              {t(l.key)}
            </NavLink>
          ))}
          <button type="button" className="lang-switch" onClick={toggleLang}>
            {t('lang.switch')}
          </button>
        </nav>
      </div>
    </header>
  );
};

export default Header;
