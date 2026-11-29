import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import '../css/form.css';
import { FaArrowRight, FaArrowLeft } from 'react-icons/fa6';
import Header from '../components/Header';
import { useLang } from '../i18n/LanguageContext';
import { API_BASE } from '../config';

const labelStyle = { marginRight: '20px', fontSize: '25px', marginTop: '20px' };
const optionStyle = { marginRight: '20px', fontSize: '20px', marginTop: '10px' };

const Form = () => {
    const navigate = useNavigate();
    const { t } = useLang();
    const [step, setStep] = useState(1);
    const [formData, setFormData] = useState({
        age: '',
        income: '',
        caste: 'general',
        gender: '',
        isMinority: 'no',
        isPhysicallyChallenged: 'no',
    });
    const [errorKey, setErrorKey] = useState('');

    const handleInputChange = (e) => {
        const { name, value } = e.target;
        setFormData({ ...formData, [name]: value });
    };

    const handlePrevStep = () => {
        if (step > 1) {
            setStep(step - 1);
            setErrorKey('');
        }
    };

    const handleNextStep = () => {
        setErrorKey('');
        if (step < 6) setStep(step + 1);
    };

    const handleFindSchemes = async () => {
        if (!/^\d+$/.test(String(formData.age).trim())) {
            setStep(1);
            setErrorKey('form.errAge');
            return;
        }
        if (!/^\d+$/.test(String(formData.income).trim().replace(/,/g, ''))) {
            setStep(2);
            setErrorKey('form.errIncome');
            return;
        }
        if (!formData.gender) {
            setStep(4);
            setErrorKey('form.errGender');
            return;
        }
        setErrorKey('');
        try {
            const response = await fetch(`${API_BASE}/find-schemes`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData),
            });
            if (!response.ok) throw new Error('Network response was not ok');
            const result = await response.json();
            if (result) navigate('/result', { state: { result } });
        } catch (error) {
            console.error('Error fetching data:', error);
        }
    };

    const radio = (name, value, label) => (
        <label style={optionStyle}>
            <input
                style={{ marginRight: '2px' }}
                type="radio"
                name={name}
                value={value}
                checked={formData[name] === value}
                onChange={handleInputChange}
            />
            {label}
        </label>
    );

    const renderForm = () => {
        switch (step) {
            case 1:
                return (
                    <div>
                        <label style={labelStyle}>{t('form.age')}</label>
                        <input type="text" inputMode="numeric" name="age" value={formData.age} onChange={handleInputChange} required />
                    </div>
                );
            case 2:
                return (
                    <div>
                        <label style={labelStyle}>{t('form.income')}</label>
                        <input type="text" inputMode="numeric" name="income" value={formData.income} onChange={handleInputChange} required />
                    </div>
                );
            case 3:
                return (
                    <div>
                        <label style={labelStyle}>{t('form.caste')}</label>
                        <select style={{ width: '200px', fontSize: '25px' }} name="caste" value={formData.caste} onChange={handleInputChange}>
                            <option value="general">{t('form.general')}</option>
                            <option value="sc">SC</option>
                            <option value="st">ST</option>
                            <option value="obc">OBC</option>
                        </select>
                    </div>
                );
            case 4:
                return (
                    <div>
                        <label style={labelStyle}>{t('form.gender')}</label>
                        <div>
                            {radio('gender', 'male', t('form.male'))}
                            {radio('gender', 'female', t('form.female'))}
                            {radio('gender', 'other', t('form.other'))}
                        </div>
                    </div>
                );
            case 5:
                return (
                    <div>
                        <label style={labelStyle}>{t('form.minority')}</label>
                        <div>
                            {radio('isMinority', 'yes', t('form.yes'))}
                            {radio('isMinority', 'no', t('form.no'))}
                        </div>
                    </div>
                );
            case 6:
                return (
                    <div>
                        <label style={labelStyle}>{t('form.disabled')}</label>
                        <div>
                            {radio('isPhysicallyChallenged', 'yes', t('form.yes'))}
                            {radio('isPhysicallyChallenged', 'no', t('form.no'))}
                        </div>
                    </div>
                );
            default:
                return null;
        }
    };

    return (
        <div>
            <Header />
            <div id="formdiv">
                <h3 id="heading3">{t('form.heading')}</h3>
                <div id="container">
                    <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${(step / 6) * 100}%` }}></div>
                    </div>
                    <h2 style={{ marginBottom: '30px' }}>{t('form.step', { step })}</h2>
                    {renderForm()}
                    {step > 1 && <button id="prev" onClick={handlePrevStep}><FaArrowLeft /></button>}
                    {step < 6 && <button id="next" onClick={handleNextStep}><FaArrowRight /></button>}
                </div>
                {errorKey && <p style={{ color: '#f87171', marginTop: '16px' }}>{t(errorKey)}</p>}
                <button id="find" onClick={handleFindSchemes}>{t('form.find')}</button>
            </div>
        </div>
    );
};

export default Form;
