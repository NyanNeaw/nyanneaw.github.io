import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import './styles/tokens.css';
import './styles/base.css';
import './styles/intro.css';
import './styles/site.css';
import './styles/interaction.css';
import './styles/fx.css';
import './styles/sound.css';
import './styles/pause.css';

import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
