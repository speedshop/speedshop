import type { HomeRouteData } from '../routes';
import { Link } from '../LinkContext';
import { ContactCta, WordmarkSvg } from '../components';

export default function HomePage({ data }: { readonly data: HomeRouteData }) {
  return (
    <div className="container home-page">
      <div className="row margin-top-xl">
        <div className="column column-50 column-mobile-100">
          <h1 className="home-wordmark">
            <WordmarkSvg />
            <span className="sr-only">Speedshop</span>
          </h1>
          <div id="big-black-bar">
            <canvas
              id="sslogocanvas"
              aria-hidden="true"
              style={{ display: 'block', width: '100%', height: '100%', opacity: 0, transition: 'opacity 180ms' }}
            />
          </div>
          <ContactCta />

          <div className="home-content">
            <p className="home-desktop-intro">
              Speedshop is a Ruby on Rails performance consultancy that optimizes the full stack -
              frontend, backend and environment - to generate revenue and cut scaling costs for
              businesses on Rails through tools, information and training. Fast sites are profitable
              sites. Speed is a feature.
            </p>

            <p>
              <b>New:</b> <a href="https://www.speedshop.co.jp">日本に支社があります</a>.
            </p>

            <h2>Products and Services</h2>

            <ul>
              <li>
                <a href="https://nateberk.gumroad.com">
                  <b>Books on Rails Performance</b>
                </a>
                , including The Complete Guide to Rails Performance, Sidekiq in Practice, and The
                Ruby on Rails Performance Apocrypha.
              </li>
              <li>
                <Link href="/retainer.html">
                  <b>Ongoing support</b>
                </Link>{' '}
                for Ruby performance excellence. Would you like a principal-level engineer to
                &ldquo;own&rdquo; the performance and scalability of your Ruby application? We can
                help.
              </li>
              <li>
                <Link href="/slack.html">
                  <b>The Rails Performance Slack</b>
                </Link>
                , an online community of more than 6,000 professional Rails developers, running for
                over 10 years.
              </li>
              <li>
                <Link href="/blog/">
                  <b>Speedshop Blog</b>
                </Link>
                , the number one Ruby on Rails performance blog on the &apos;net.
              </li>
              <li>
                <a href="https://eepurl.com/cr4fDj">
                  <b>The Speedshop Newsletter</b>
                </a>
                , an email newsletter that talks about issues surrounding optimizing and scaling
                Ruby web applications (browse the{' '}
                <Link href="/four-line-fridays.html">Four Line Fridays archive</Link>).
              </li>
              <li>
                <Link href="/status.html">
                  <b>SLA Status</b>
                </Link>
                , our live client response-time SLA history and 12-month work log.
              </li>
            </ul>

            <h2>Who is Speedshop?</h2>

            <p>
              <img
                className="home-person-photo"
                alt="Pixel art of Nate Berkopec"
                style={{
                  float: 'left',
                  marginRight: '1em',
                  imageRendering: 'pixelated',
                  height: '128px',
                  width: 'auto',
                }}
                src="/assets/img/nate.png"
                width={128}
                height={128}
                loading="lazy"
                decoding="async"
              />
              <a href="https://www.nateberkopec.com/">
                <b>Nate Berkopec</b>
              </a>
              . I&apos;ve been working on Ruby on Rails applications for almost 15 years. I help
              maintain Puma, the popular open-source Ruby application server. You&apos;re probably
              running my code on your Rails server right now, somewhere. I&apos;ve given{' '}
              <a href="https://www.rubyvideo.dev/speakers/nate-berkopec">
                talks at dozens of conferences
              </a>
              .
            </p>

            <p>
              <img
                className="home-person-photo"
                alt="Pixel art of Yuki Nishijima"
                style={{
                  float: 'left',
                  marginRight: '1em',
                  imageRendering: 'pixelated',
                  height: '128px',
                  width: 'auto',
                }}
                src="/assets/img/yuki.png"
                width={128}
                height={128}
                loading="lazy"
                decoding="async"
              />
              <a href="https://github.com/yuki24">
                <b>Yuki Nishijima</b>
              </a>
              . Yuki is a 15-year veteran of Ruby and member of the Ruby Core Team. Yuki wrote the
              did_you_mean gem, which you&apos;ve probably noticed in your error messages before.
              Yuki is a former Pivot, and has worked for companies like Toyota and Art.sy.
            </p>

            <h2>Trusted By:</h2>

            <ul className="trusted-by-list">
              {data.clients.map((client) => (
                <li key={client}>{client}</li>
              ))}
              <li>... and more.</li>
            </ul>

            <h2>Philosophy</h2>

            <ul>
              <li>
                <b>Full-stack and user-first.</b> Your users have to go through the full stack to
                use your application - so we optimize at every level. All performance optimization
                flows from the end-user experience.
              </li>
              <li>
                <b>Never underestimate developers.</b> Many performance tools, consultancies and
                teams today believe that developers only have a limited capacity to understand
                performance issues. Speedshop believes in the unlimited capacity of software
                developers to learn, and that even the most complex performance issue is not out of
                the reach of any.
              </li>
              <li>
                <b>Performance and deployment are essentials, not luxuries.</b> All organizations
                have performance goals and targets, but they are left unstated. Is it acceptable for
                this page to load in more than 2 minutes? No? Then you have a requirement. What is
                measured is managed.
              </li>
              <li>
                <b>Optimization without measurement is premature.</b> By applying a rigorous,
                scientific process to optimization we can be certain that optimizations are
                necessary and successful.
              </li>
              <li>
                <b>Measurement is worthless without context.</b> Measurement is not a panacea.
                Relative benchmarking (% improved/faster) should generally not be used when an
                absolute benchmark (# of milliseconds/seconds faster) would be more relevant and
                provide more context. Metrics alone cannot help if they are not understood.
              </li>
              <li>
                <b>Simple and fast are complements, not mutually exclusive.</b> We cannot optimize
                what we do not understand. Code that is simple is usually also fast. Optimizing code
                does not necessarily make it more complicated or harder to read.
              </li>
              <li>
                <b>Experimentation over best practice.</b> Best-practice-driven development allows
                lazy decision-making. Instead, we can use precise measurement and abundant
                experimentation to determine what works in a specific organization.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
