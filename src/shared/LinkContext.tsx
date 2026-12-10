import { createContext, type ComponentChildren, type JSX } from 'preact';
import { useContext, useEffect, useRef } from 'preact/hooks';
import { toDataEndpoint } from './routes';

export interface RouterContextValue {
  readonly currentPath: string;
  readonly navigate: (to: string) => void;
  readonly prefetch: (to: string) => void;
}

const noop = () => {};

export const RouterContext = createContext<RouterContextValue>({
  currentPath: '/',
  navigate: noop,
  prefetch: noop,
});

export function useRouter(): RouterContextValue {
  return useContext(RouterContext);
}

export interface LinkProps extends Omit<JSX.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  readonly href: string;
  readonly prefetchMode?: 'viewport' | 'intent' | 'none';
  readonly children?: ComponentChildren;
}

export function Link({
  href,
  prefetchMode = 'viewport',
  onClick,
  onMouseEnter,
  onFocus,
  children,
  ...rest
}: LinkProps) {
  const { navigate, prefetch } = useRouter();
  const ref = useRef<HTMLAnchorElement>(null);
  const isInternal = href.startsWith('/') && toDataEndpoint(href) !== null;

  useEffect(() => {
    if (!isInternal || prefetchMode !== 'viewport') return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            prefetch(href);
            observer.disconnect();
            break;
          }
        }
      },
      { rootMargin: '150px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [href, isInternal, prefetch, prefetchMode]);

  return (
    <a
      ref={ref}
      href={href}
      onMouseEnter={(e) => {
        if (typeof onMouseEnter === 'function') onMouseEnter(e);
        if (isInternal && prefetchMode !== 'none') prefetch(href);
      }}
      onFocus={(e) => {
        if (typeof onFocus === 'function') onFocus(e);
        if (isInternal && prefetchMode !== 'none') prefetch(href);
      }}
      onClick={(e) => {
        if (typeof onClick === 'function') onClick(e);
        if (
          e.defaultPrevented ||
          !isInternal ||
          e.metaKey ||
          e.ctrlKey ||
          e.shiftKey ||
          e.altKey ||
          e.button !== 0
        ) {
          return;
        }
        e.preventDefault();
        navigate(href);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
