import React, { useState } from 'react';
import '../css/faq.css';
import Header from '../components/Header';
import { useLang } from '../i18n/LanguageContext';

const FAQ = () => {
  const { t } = useLang();
  const faqData = [1, 2, 3, 4].map((n) => ({ question: t(`faq.q${n}`), answer: t(`faq.a${n}`) }));
  const [activeAccordion, setActiveAccordion] = useState(null);

  const toggleAccordion = (index) => {
    setActiveAccordion((prev) => (prev === index ? null : index));
  };

  return (
    <div>
      <Header />

      <h2 id="heading">{t('faq.heading')}</h2>
      <p id="heading" style={{ marginTop: '20px' }}>{t('faq.tap')}</p>

      <div className="layout">
        {faqData.map((item, index) => (
          <div className={`accordion ${index === activeAccordion ? 'active' : ''}`} key={index}>
            <div className="accordion__question" onClick={() => toggleAccordion(index)}>
              <p>{item.question}</p>
            </div>
            <div className="accordion__answer">
              <p>{item.answer}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default FAQ;
