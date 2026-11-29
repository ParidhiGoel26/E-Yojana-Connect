import './App.css';
import 'bootstrap/dist/css/bootstrap.min.css';
import {BrowserRouter,Routes,Route} from 'react-router-dom'
import Home from './pages/home';
import About from './pages/about';
import Contact from './pages/contact';
import FAQ from './pages/faq';
import Form from './pages/form';
import ResultPage from './pages/result';
import Copilot from './components/Copilot';
import Admin from './pages/admin';
import SplashScreen from './components/SplashScreen';
import { LanguageProvider } from './i18n/LanguageContext';

function App() {
  return (
    <LanguageProvider>
    <SplashScreen/>
    <BrowserRouter>
    <Routes>

    <Route path='/' element={<Home/>}></Route>
    <Route path='/about' element={<About/>}></Route>
    <Route path='/contact' element={<Contact/>}></Route>
    <Route path='/faq' element={<FAQ/>}></Route>
    <Route path='/apply' element={<Form/>}></Route>
    <Route path='/result' element={<ResultPage/>}></Route>
    <Route path='/admin' element={<Admin/>}></Route>
    <Route path='/admin-login' element={<Admin/>}></Route>

    </Routes>
    <Copilot/>
    </BrowserRouter>
    </LanguageProvider>
  );
}

export default App;
