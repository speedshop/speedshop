import type { ComponentChildren } from 'preact';

export function AppShell({ children }: { readonly children: ComponentChildren }) {
  return (
    <main aria-label="Content" tabIndex={-1} style={{ outline: 'none' }}>
      {children}
    </main>
  );
}
