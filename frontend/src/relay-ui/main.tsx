// Entry of the relay's local page (`gray-assistant ui`), built by relay-ui/vite.config.ts into
// workers/packages/relay-kit/assets/ui. Same fonts, tokens and design system as Gray's console.
import '../styles.css';
import '../fonts/geist.css';
import './relay-ui.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { UiProvider } from '../ui';
import { AppErrorBoundary } from '../runtime/AppErrorBoundary';
import { App } from './App';
import { createQueryClient } from './data';

const client = createQueryClient();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* The last resort, for an error in the shell itself; a page's own error stays in the page (App.tsx). */}
    <QueryClientProvider client={client}><UiProvider><AppErrorBoundary><App /></AppErrorBoundary></UiProvider></QueryClientProvider>
  </StrictMode>,
);
