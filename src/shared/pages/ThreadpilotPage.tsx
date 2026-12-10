import type { ThreadpilotRouteData } from '../routes';
import { Link } from '../LinkContext';
import { MailchimpForm, WordmarkSvg } from '../components';

export default function ThreadpilotPage({ data: _data }: { readonly data: ThreadpilotRouteData }) {
  return (
    <>
      <header className="threadpilot-coming-soon-hero">
        <div className="container container-narrow">
          <Link className="threadpilot-wordmark" href="/" aria-label="Speedshop homepage">
            <WordmarkSvg />
          </Link>
          <h1>
            Never set threads again
            <br />
            in Puma or Sidekiq.
          </h1>
          <p className="threadpilot-deck">
            Threadpilot adaptively tunes your Sidekiq and Puma processes at runtime, in response to
            your real workloads. Improve throughput by up to 5-10x, without excessive latency or
            memory use.
          </p>
        </div>
      </header>

      <div className="container container-narrow threadpilot-coming-soon">
        <div className="row">
          <div className="column">
            <h2>If you&apos;re tired of guessing at the perfect thread count, we&apos;ve solved it.</h2>
            <p>
              For over ten years, as the author of the Complete Guide to Rails Performance,
              I&apos;ve taught people about Ruby&apos;s Global VM Lock (GVL) and how it impacts
              thread settings in multithread execution environments like Puma and Sidekiq.
              It&apos;s extremely complicated, and takes many hours to grok properly.
            </p>
            <p>And even when you do understand it, you have the following problems to solve:</p>
            <ul>
              <li>
                <b>How will I observe my workload&apos;s time spent waiting in IO?</b> In order to
                set thread counts properly, you need to know what % of the time the GVL is sitting
                unlocked. How will you do that?
              </li>
              <li>
                <b>What happens if my workload changes?</b> Even if you do know what percent of the
                time your workload spends waiting on IO, is that a constant number? What if you have
                a batch of Sidekiq jobs which spend 60 seconds waiting on an upstream HTTP API, and
                then a batch of Sidekiq jobs doing something CPU heavy like Fibonacci sequences?
              </li>
            </ul>
            <p>
              We realized that the only answer was that Sidekiq and Puma have to self-tune. So,
              after 18 months of research and development, we&apos;ve now built that.
            </p>
          </div>
        </div>

        <section className="threadpilot-signup" aria-labelledby="threadpilot-signup-heading">
          <h2 id="threadpilot-signup-heading">Sign up to be notified on launch</h2>
          <p>
            Threadpilot is already in production at a handful of Speedshop clients. We will be
            making it available to the public soon. To get notified, join Speedshop&apos;s email
            list.
          </p>
          <MailchimpForm />
        </section>
      </div>
    </>
  );
}
