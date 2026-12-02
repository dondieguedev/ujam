import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource/lora/400.css'; import '@fontsource/lora/700.css';
import '@fontsource/montserrat/400.css'; import '@fontsource/montserrat/500.css'; import '@fontsource/montserrat/600.css'; import '@fontsource/montserrat/700.css';
import './styles.css';
import './i18n/index.js';
import App from './App.jsx';
import { AuthProvider } from './auth.jsx';
import { ToastProvider, StepUpHost } from './ui.jsx';
import { ThemeProvider } from './theme.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode><BrowserRouter><ThemeProvider><ToastProvider><AuthProvider><App /><StepUpHost /></AuthProvider></ToastProvider></ThemeProvider></BrowserRouter></StrictMode>,
);
if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  } else {
    // En dev : désactiver le SW pour éviter qu'il intercepte les requêtes Vite
    navigator.serviceWorker.getRegistrations().then((regs) => {
      for (const reg of regs) reg.unregister();
    });
  }
}
