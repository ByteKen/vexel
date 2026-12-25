import 'twemoji-colr-font/twemoji.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppErrorBoundary } from '@/components/shared/app-error-boundary';
import { ensureTwemojiFontLoaded } from '@/lib/drawings/emoji-geometry-utils';
import { RootLayout } from './root-layout';
import '@/styles/globals.css';

ensureTwemojiFontLoaded();

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found in document.');
}

createRoot(rootEl).render(
  <StrictMode>
    <AppErrorBoundary>
      <RootLayout />
    </AppErrorBoundary>
  </StrictMode>,
);
