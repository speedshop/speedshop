import type { ComponentChildren } from 'preact';

export function AppShell({ children }: { readonly children: ComponentChildren }) {
  return <main aria-label="Content">{children}</main>;
}
