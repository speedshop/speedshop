import type { RetainerRouteData } from '../routes';
import { Link } from '../LinkContext';
import { ContactCta, WorkLast12Months } from '../components';

const AVAILABILITY_META = {
  available: { icon: '✅', label: 'Available' },
  limited: { icon: '⚠️', label: 'Limited' },
  full: { icon: '❌', label: 'Full' },
} as const;

export default function RetainerPage({ data }: { readonly data: RetainerRouteData }) {
  return (
    <>
      <Link href="/" className="retainer-logo-viz-link" aria-label="Speedshop homepage">
        <div className="retainer-logo-viz">
          <img
            src="/assets/icons/speedshop_s.svg"
            alt="Speedshop"
            width={72}
            height={60}
            loading="eager"
            decoding="async"
          />
          <canvas id="sslogocanvas" data-viz-name="signal" aria-hidden="true" />
        </div>
      </Link>

      <div className="container retainer-page">
        <div className="row">
          <div className="column">
            <h1 className="retainer-title">
              Performance monitoring, roadmapping, and support.
              <br />
              100% managed by Speedshop.
            </h1>
            <div className="retainer-hero-cta">
              <a className="button" href="https://savvycal.com/nateberkopec/join-the-retainer">
                Book a call
              </a>
              <a className="retainer-hero-jump" href="#availability">
                Pricing &amp; availability &darr;
              </a>
            </div>
          </div>
        </div>

        <div className="row" style={{ marginTop: '3.5rem' }}>
          <div className="column">
            <p>
              Do you ever stare at your APM dashboard and wonder: what the hell did I install this
              for? You don&apos;t understand 90% of the numbers, and if you were asked to find
              important metrics such as time spent waiting on GC, time spent waiting on I/O, the
              95th percentile latency of your external services, or others, you wouldn&apos;t have
              any idea where to even start.
            </p>

            <h2>Slow site, but you don&apos;t know where to start?</h2>

            <p>
              You know you want to improve the performance of your Ruby web application. Perhaps{' '}
              <b>customers are complaining, or churning out</b> because they feel like they&apos;re
              &ldquo;too big&rdquo; for your platform these days. You&apos;ve got a solid product
              engineering team, but maybe you don&apos;t feel like your operational chops are quite
              there yet. In any case, you&apos;d rather that your current engineers focus on
              delivering features, and only spend the minimal amount of time on perf work required
              to put out the fires and move on.
            </p>

            <p>
              Or, maybe you feel like the lights just aren&apos;t staying on. Every time a new big
              client gets brought on, or an influx of traffic hits the app, everything starts to
              &ldquo;brown out&rdquo; like the local power plant just fizzled in and out. You might
              have a bandaid for today, but why does this keep happening?
            </p>

            <p>
              Have you ever felt like every time you actually tried to fix a performance problem,
              it was like <b>quicksand for your engineers</b>? Days become weeks, weeks may even
              become months, and yet there&apos;s no concrete progress, and customers are still
              complaining?
            </p>

            <h2>Replicating a proven playbook at your business</h2>

            <p>
              From 2022 to 2024,{' '}
              <a href="https://medium.com/gusto-engineering/how-we-made-gusto-page-loads-40-faster-245cea3d090e">
                Speedshop was able to reduce page load times at Gusto by over 40% across the entire
                application.
              </a>{' '}
              That&apos;s a massive improvement for a multi-billion dollar business with hundreds of
              Rails engineers. For businesses of any size, we can take the relevant parts of that
              proven process and bring it to your organization.
            </p>

            <p>
              {data.trackRecord.retainer_clients} businesses have already joined this program since
              its creation in 2024, and seen similar results. We&apos;ll work with you to identify
              what key metrics are important to your business, and then make that our goal to
              improve over the 6 month contract period.
            </p>

            <h2>What we&apos;ve done in the last 365 days</h2>

            <p>
              These <b>{data.trackRecord.work_total}</b> individual pieces of work are logged and
              updated daily from our internal notes. You can also inspect our{' '}
              <Link href="/status.html">live SLA response-time history</Link>.
            </p>

            <WorkLast12Months categories={data.trackRecord.work_last_12_months} expanded />

            <h2>An optimized app, delivered continuously</h2>

            <p>There are three critical components to any successful performance effort:</p>

            <ol>
              <li>
                <b>Extensive and correct instrumentation.</b> You need to have the tooling and
                observability installed correctly and measuring the numbers which need to be
                measured. It goes far beyond just adding an APM to your Gemfile and calling it a
                day.
              </li>
              <li>
                <b>Sufficient performance skills.</b> Speedshop has taught hundreds of Rails
                developers how to optimize Rails apps, through workshops, books, and on-site
                training. Through this ongoing service, we can provide targeted training where
                required.
              </li>
              <li>
                <b>Clear technical direction.</b> Metrics are good, but you need to turn them into
                concrete work: stories, tickets, or whatever your existing system is, we&apos;ll
                turn performance metrics into work that needs to be done, and provide context on
                priority and difficulty of implementation.
              </li>
            </ol>

            <p>
              <b>This service provides all three.</b> And, it&apos;s all customized to your
              specific situation. Scalability got you down but page latency looks ok? Sounds good,
              we&apos;ll focus on that. Sidekiq a dumpster fire but the web process looking fine?
              Let&apos;s fix your background jobs!
            </p>

            <h2>What does the service entail?</h2>

            <p>
              This is a monthly retainer that provides <b>a performance product owner</b> for your
              organization for the purpose of optimizing performance and scalability.
            </p>

            <p>
              You&apos;ll give Speedshop access to <b>your performance metric provider</b>, such as
              New Relic, Skylight or Scout, and any other server metrics. We&apos;ll also need read
              (not write) access to <b>your source code</b>. We&apos;ll discuss your particular
              performance needs - need a tuneup for the frontend or backend (or both)? Do you have
              memory issues? Are a few particular workers or controller actions cramping your style?
            </p>

            <p>Once that&apos;s done, here&apos;s what we provide:</p>

            <ol>
              <li>
                <b>Performance monitoring and roadmap management, 100% managed by Speedshop</b>.
                Monitoring performance issues, creating tickets/roadmaps or otherwise &ldquo;scoping
                work&rdquo; based on these, will no longer be your problem. You should feel like
                the assessment of perf related concerns and identification of &ldquo;what needs
                fixing and how to do it&rdquo; is no longer on your plate. You&apos;ll also know
                that any perf work you do will actually be successful and have customer impact - no
                more barking up the wrong tree for weeks on end and ending up with half-solutions.
              </li>
              <li>
                Setup of <b>automated alerts and dashboards.</b>
              </li>
              <li>
                <b>Monthly reporting</b> with comments from Nate.
              </li>
              <li>
                <b>Biweekly office hours</b> for synchronous discussion with Nate.
              </li>
              <li>
                <b>Unlimited pull request review</b> for perf-related work.
              </li>
              <li>
                <b>Unlimited async access</b> for perf-related issues via Slack/team chat.
              </li>
              <li>
                Your entire team will get access to{' '}
                <b>
                  <a href="https://nateberk.gumroad.com/">all of my written products and books</a>
                </b>{' '}
                plus the Rails Performance Workshop, a $600 value per person.
              </li>
            </ol>

            <h2 id="availability">Let&apos;s get started.</h2>

            <p>
              This ongoing retainer service is available for $3,000 USD, monthly. Contracts are a
              six-month term. Many of our customers end up renewing.
            </p>

            <h2>Availability</h2>

            <table className="availability-table">
              <thead>
                <tr>
                  {data.availability.map((month) => {
                    const [monthName, year] = month.label.split(' ');
                    return (
                      <th key={month.label} scope="col">
                        {monthName}
                        {year ? (
                          <>
                            {' '}
                            <span className="availability-year">{year}</span>
                          </>
                        ) : null}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                <tr>
                  {data.availability.map((month) => {
                    const meta = AVAILABILITY_META[month.status];
                    return (
                      <td key={month.label}>
                        <span className={`availability-status availability-${month.status}`}>
                          <span aria-hidden="true">{meta.icon}</span> {meta.label}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>

            <div className="availability-legend">
              <p>
                <strong>Legend:</strong>
              </p>
              <ul>
                <li>
                  <span aria-hidden="true">✅</span> <strong>Available</strong> - 3+ spots open
                </li>
                <li>
                  <span aria-hidden="true">⚠️</span> <strong>Limited</strong> - 1-2 spots remaining
                </li>
                <li>
                  <span aria-hidden="true">❌</span> <strong>Full</strong> - No spots available
                </li>
              </ul>
            </div>

            <ContactCta
              title="Start the retainer now."
              copy="Let Speedshop own your Rails application's performance. Book a call to discuss your app, confirm availability, and get started with ongoing monitoring, roadmapping, and support."
            />

            <h2>Who&apos;s this?</h2>
            <div className="row">
              <div className="column column-75">
                <p>
                  My name is Nate Berkopec. I&apos;m a software developer and author of the{' '}
                  <a href="https://railsspeed.com">Complete Guide to Rails Performance</a>.
                  I&apos;ve previously worked for people like Gusto, Intercom.io, and more
                  YCombinator startups than I can count. I was on Shark Tank once.
                </p>
              </div>
              <div className="column column-25">
                <img
                  src="/assets/img/nate.jpg"
                  alt="Nate Berkopec"
                  width={400}
                  height={400}
                  loading="lazy"
                  decoding="async"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
