"use client";
export default function ErrorPage({ reset }: { reset: () => void }) { return <section className="panel empty-state"><h2>We couldn’t load this page</h2><p>Check your connection and try again.</p><button className="button primary" onClick={reset}>Try again</button></section>; }
