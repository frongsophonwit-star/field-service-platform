import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {initAutoUpdate} from './utils/autoUpdate.ts';

initAutoUpdate();

createRoot(document.getElementById('root')!).render(<App />);
