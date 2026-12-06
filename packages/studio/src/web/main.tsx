import '@radix-ui/themes/styles.css';
import './studio.css';
import { Theme } from '@radix-ui/themes';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';

const rootEl = document.getElementById('studio-root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <Theme
        appearance="dark"
        accentColor="crimson"
        grayColor="slate"
        panelBackground="translucent"
        radius="medium"
      >
        <App />
      </Theme>
    </StrictMode>,
  );
}
