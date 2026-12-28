import { notFound } from 'next/navigation';

/** Sends unmatched localized URLs to the localized not-found page. */
export default function CatchAllPage() {
  notFound();
}
