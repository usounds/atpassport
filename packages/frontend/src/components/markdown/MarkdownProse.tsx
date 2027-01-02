import * as React from 'react';
import type { Components } from 'react-markdown';
import { Link } from '@/i18n/routing';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export type MarkdownProseOptions = {
  renderBlueskyEmbed?: (raw: string) => React.ReactNode;
  headingIds?: Map<number, string>;
};

const LINK_CLASS =
  'rounded-sm font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

const HEADING_FOCUS_CLASS =
  'rounded-sm focus:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

const BLUESKY_EMBED_LANGUAGE_CLASS = 'language-bluesky-embed';

function hasClassToken(className: string | undefined, token: string): boolean {
  return (className ?? '').split(/\s+/).includes(token);
}

function isInternalAtPassportHref(href: string): boolean {
  return (
    href.startsWith('/') ||
    href === 'https://atpassport.net' ||
    href.startsWith('https://atpassport.net/') ||
    href === 'https://dev.atpassport.net' ||
    href.startsWith('https://dev.atpassport.net/')
  );
}

function normalizeAtPassportHref(href: string): string {
  return href.replace(/^https:\/\/(dev\.)?atpassport\.net(\/[a-z]{2})?/, '');
}

function reactNodeToText(node: React.ReactNode): string {
  if (typeof node === 'string') return node;
  if (typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(reactNodeToText).join('');
  if (React.isValidElement(node)) {
    return reactNodeToText((node.props as { children?: React.ReactNode }).children);
  }
  return '';
}

export function createMarkdownComponents(
  overrides?: Partial<Components>,
  options?: MarkdownProseOptions
): Components {
  const defaults: Components = {
    p: ({ children }) => (
      <p className="m-0 mb-4 text-base leading-[1.8] [overflow-wrap:break-word] last:mb-0">
        {children}
      </p>
    ),
    a: ({ href, children }) => {
      if (href?.startsWith('#')) {
        return (
          <a href={href} className={LINK_CLASS}>
            {children}
          </a>
        );
      }
      if (href && isInternalAtPassportHref(href)) {
        const finalHref = normalizeAtPassportHref(href);
        return (
          <Link href={finalHref as '/'} className={LINK_CLASS}>
            {children}
          </Link>
        );
      }
      return (
        <a href={href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
          {children}
        </a>
      );
    },
    h2: ({ children, node }) => {
      const line = node?.position?.start?.line;
      const id = line === undefined ? undefined : options?.headingIds?.get(line);
      return (
        <h2
          id={id}
          tabIndex={id ? -1 : undefined}
          className={
            id
              ? `mt-8 mb-3 scroll-mt-24 font-heading text-xl leading-[1.4] font-bold first:mt-0 ${HEADING_FOCUS_CLASS}`
              : 'mt-8 mb-3 scroll-mt-24 font-heading text-xl leading-[1.4] font-bold first:mt-0'
          }
        >
          {children}
        </h2>
      );
    },
    h3: ({ children, node }) => {
      const line = node?.position?.start?.line;
      const id = line === undefined ? undefined : options?.headingIds?.get(line);
      return (
        <h3
          id={id}
          tabIndex={id ? -1 : undefined}
          className={
            id
              ? `mt-6 mb-2 text-lg leading-normal font-semibold first:mt-0 scroll-mt-24 ${HEADING_FOCUS_CLASS}`
              : 'mt-6 mb-2 text-lg leading-normal font-semibold first:mt-0'
          }
        >
          {children}
        </h3>
      );
    },
    h4: ({ children }) => (
      <h4 className="mt-4 mb-2 text-base leading-normal font-semibold first:mt-0">
        {children}
      </h4>
    ),
    ul: ({ children }) => <ul className="m-0 mb-4 list-disc pl-5">{children}</ul>,
    ol: ({ children }) => <ol className="m-0 mb-4 list-decimal pl-5">{children}</ol>,
    li: ({ children }) => (
      <li className="mb-1 pl-1 text-base leading-[1.8] [overflow-wrap:anywhere] [&>p]:mb-0 last:mb-0">
        {children}
      </li>
    ),
    hr: () => <Separator decorative={false} className="my-8" />,
    blockquote: ({ children }) => (
      <blockquote className="m-0 mb-4 border-l-2 border-border pl-4 text-muted-foreground [&_p]:mb-2 [&_p:last-child]:mb-0">
        {children}
      </blockquote>
    ),
    code: ({ children }) => (
      <code className="rounded-sm bg-muted px-1 py-0.5 font-mono [overflow-wrap:anywhere]">
        {children}
      </code>
    ),
    pre: ({ children }) => {
      const codeChild = React.isValidElement(children)
        ? children
        : Array.isArray(children)
          ? children.find((child): child is React.ReactElement => React.isValidElement(child))
          : undefined;

      const codeProps = codeChild
        ? (codeChild.props as { className?: string; children?: React.ReactNode })
        : undefined;
      const codeClassName = codeProps?.className;
      const raw = codeProps ? reactNodeToText(codeProps.children) : reactNodeToText(children);

      if (
        options?.renderBlueskyEmbed &&
        hasClassToken(codeClassName, BLUESKY_EMBED_LANGUAGE_CLASS)
      ) {
        return <>{options.renderBlueskyEmbed(raw)}</>;
      }

      return (
        <pre className="mb-4 mt-2 overflow-x-auto whitespace-pre-wrap rounded-lg border border-border bg-muted p-4 font-mono text-sm leading-[1.7] [overflow-wrap:anywhere]">
          <code className="font-mono">{raw}</code>
        </pre>
      );
    },
    table: ({ children }) => (
      <Table
        containerClassName="mb-4 rounded-lg border border-border"
        containerProps={{ tabIndex: 0 }}
      >
        {children}
      </Table>
    ),
    thead: ({ children }) => <TableHeader>{children}</TableHeader>,
    tbody: ({ children }) => <TableBody>{children}</TableBody>,
    tr: ({ children }) => <TableRow>{children}</TableRow>,
    th: ({ children }) => <TableHead>{children}</TableHead>,
    td: ({ children }) => <TableCell>{children}</TableCell>,
  };

  return { ...defaults, ...overrides };
}
