import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './styles/aurora-glass-light.css';
import './styles/aurora-glass-dark.css';
import { initModalAnchoring } from './utils/modalAnchoring';
import { initBrowserDataCloudMirror } from './utils/browserDataCloudMirror';
import { initApiAuthFetch } from './utils/apiAuthFetch';
import './utils/persistenceDiagnostics';

// Attaches Firebase ID tokens cleanly to all same-origin /api/* calls
initApiAuthFetch();

// Keeps every pop-up window (view / edit / confirm) anchored to the visible screen in all modules
initModalAnchoring();

// Backs up browser-only module data (CTC, contract renewals, payslip schedule) to the cloud
initBrowserDataCloudMirror();

createRoot(document.getElementById('root')!, {
  onRecoverableError(error, errorInfo) {
    // Log as warning rather than error so that React's successful synchronous fallback
    // does not trigger automated exception catchers or dev crash overlays
    console.warn('React concurrent recoverable render notice:', error, errorInfo);
  }
}).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
