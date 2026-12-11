import type { SlackRouteData } from '../routes';
import { Link } from '../LinkContext';

export default function SlackPage({ data: _data }: { readonly data: SlackRouteData }) {
  return (
    <div className="container slack-page">
      <div className="row" style={{ marginTop: '3.5rem' }}>
        <div className="hero-content">
          <Link href="/" aria-label="Speedshop homepage">
            <img
              src="/assets/icons/speedshop_s.svg"
              alt="Speedshop"
              width={72}
              height={60}
              loading="eager"
              decoding="async"
            />
          </Link>
          <h1>
            6,000 experienced Rails devs, gathered together.
            <br />
            With 10 years of history.
          </h1>
        </div>
      </div>

      <div className="row" style={{ marginTop: '3.5rem' }}>
        <div className="column">
          <p>
            The Rails Performance Slack was originally an afterthought. When I launched the Complete
            Guide to Rails Performance in 2016, I just thought I&apos;d throw it in as one
            additional thing. Everyone who bought the book got an invite. Well, 10 years later,
            people consistently tell me it&apos;s one of their favorite things I&apos;ve ever done
            and it&apos;s not uncommon to hear it&apos;s even better than the book itself.{' '}
            <b>
              You can <a href="#get-an-invite">get an invite</a> by buying any one of my books or
              services.
            </b>
          </p>

          <h2>Conversing with Rails developers from all around the world</h2>

          <p>
            Years, years ago I used to be an active member of the Ruby Rogues&apos; Parley mailing
            list. If you&apos;re an old enough developer to remember that, you remember how great it
            was, and how big names like Sandi Metz would pop by every once in a while to
            participate. That&apos;s been my vision for the Slack since the beginning, and I think
            we&apos;ve succeeded.
          </p>

          <p>We&apos;ve got a number of channels on the Slack:</p>

          <ul>
            <li>
              <b>#general</b> is our catch-all for Rails and Ruby performance.
            </li>
            <li>
              <b>#help</b> is your &ldquo;ask a panel of senior/staff Rails developers
              anything&rdquo; channel, not just perf.
            </li>
            <li>
              <b>#casestudies</b> is a never-ending stream of performance wins and stories.
            </li>
            <li>
              <b>#frontend</b> is for discussing the <i>other</i> part of your stack.
            </li>
            <li>
              <b>#ai-dev</b> is our most recent and probably busiest addition.
            </li>
            <li>
              <b>#security</b> is also more popular than ever.
            </li>
            <li>
              <b>#links</b> is our mini social-feed/Hacker News replacement.
            </li>
          </ul>

          <div style={{ marginBottom: '2.5rem' }} className="row">
            <div className="column column-50 column-collapsible">
              <p>
                Everyone in the Slack has purchased something from me, so there&apos;s a bit of a
                built-in quality gate. We&apos;ve never had any spammers or weirdos, because
                we&apos;re all professionals who bought the same product or service.
              </p>
              <p>
                And, it&apos;s just in Slack, which we all already use. So, it sits on the side of
                your existing Slack bar, making it easy to pop in and check every once in a while
                without any pressure.
              </p>
              <p>
                A number of Rails and Ruby core team developers are active participants. Give
                &apos;em a thank you if you see them!
              </p>
            </div>
            <div className="column column-50 column-collapsible">
              <img
                src="/assets/img/slack-announcements.jpg"
                alt="The #announcements channel of the Rails Performance Slack"
                width={1348}
                height={1011}
                loading="lazy"
                decoding="async"
              />
            </div>
          </div>

          <h2>10 years of conversation histories available for export</h2>

          <div style={{ marginBottom: '2.5rem' }} className="row">
            <div className="column column-50 column-collapsible">
              <img
                src="/assets/img/slack-general-march-2016.jpg"
                alt="The first messages ever posted in the Rails Performance Slack's #general channel, March 2016"
                width={1600}
                height={1200}
                loading="lazy"
                decoding="async"
              />
            </div>
            <div className="column column-50 column-collapsible">
              <p>
                Over the years, Slack has done a number of things to try to kick free communities
                off their platform. Yet, we&apos;ve persisted. Recently, I spent some tokens and
                built a process that makes ongoing exports from our Slack, including all history
                going back to the very beginning.
              </p>
              <p>
                With a simple DM to our trusty @speedy bot, you get an archived .zip copy of all 10
                years of Slack history in various formats, both human- and agent-readable.
              </p>
            </div>
          </div>

          <div className="row">
            <div className="column">
              <p>Here are some past conversations you might be interested in:</p>
              <ul>
                <li>
                  Watching <b>@schneems</b> live-trace a memory leak in 2016, all the way down to a
                  proc retaining a singleton class.
                </li>
                <li>
                  <b>Hongli Lai</b> workshopping his malloc_trim patch for Ruby memory bloat with
                  the community in 2019.
                </li>
                <li>
                  <b>Noah Gibbs</b> sharing Shopify&apos;s first YJIT benchmark numbers with us in
                  2021, before YJIT had shipped anywhere.
                </li>
                <li>
                  Mastodon&apos;s <b>Renaud Chaput</b> reporting mastodon.social&apos;s Ruby 3.3 +
                  YJIT deploy in 2024: ~15% faster response times.
                </li>
                <li>
                  Auctionet&apos;s 2024 move from Heroku to bare metal: a hosting bill cut from
                  $200k to $20k a year, and one admin page that went from 300 seconds to 150
                  milliseconds.
                </li>
              </ul>
            </div>
          </div>

          <h2 id="get-an-invite">Join us today</h2>

          <p>
            Come on in! We&apos;d love to have you. Buy any one of Speedshop&apos;s products or
            services, and you&apos;ll get an invite.
          </p>

          <ul>
            <li>
              <a href="https://www.railsspeed.com/">
                <b>The Complete Guide to Rails Performance</b>
              </a>
              . A full-stack performance book that gives you the tools to make Ruby on Rails
              applications faster, more scalable, and simpler to maintain.
            </li>
            <li>
              <a href="https://nateberk.gumroad.com/l/sidekiqinpractice">
                <b>Sidekiq in Practice</b>
              </a>
              . An interactive workshop that shows you how to take Sidekiq from 1 to 1,000 jobs per
              second.
            </li>
            <li>
              <a href="https://nateberk.gumroad.com/l/apocrypha">
                <b>The Ruby on Rails Performance Apocrypha</b>
              </a>
              . A light-hearted ramble around a jumble of performance-related topics.
            </li>
            <li>
              <Link href="/retainer.html">
                <b>Join our retainer service</b>
              </Link>
              . Companies on retainer get invites for their entire team.
            </li>
          </ul>

          <a
            className="button"
            style={{
              fontFamily: 'Helvetica Neue,Helvetica,Arial',
              fontSize: '2rem',
              marginBottom: '2.5rem',
            }}
            href="https://nateberk.gumroad.com/"
          >
            Buy any book for an invite
          </a>

          <h2>Who&apos;s this?</h2>
          <div className="row">
            <div className="column column-75">
              <p>
                My name is Nate Berkopec. I&apos;m a software developer and author of the{' '}
                <a href="https://railsspeed.com">Complete Guide to Rails Performance</a>. I&apos;ve
                previously worked for people like Gusto, Intercom.io, and more YCombinator startups
                than I can count. I was on Shark Tank once.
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
  );
}
