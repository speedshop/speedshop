import { WORDMARK_SVG } from '../generated/site-data';
import type { TrackRecordWork } from '../generated/site-data';

export function WordmarkSvg() {
  return <span dangerouslySetInnerHTML={{ __html: WORDMARK_SVG }} />;
}

export function ContactCta({
  title = 'Speed is a feature.',
  copy = "We're a Ruby on Rails performance consultancy. We help you make your application faster and cut scaling costs.",
}: {
  readonly title?: string;
  readonly copy?: string;
}) {
  return (
    <section className="contact-cta" id="contact-cta" aria-labelledby="contact-cta-title">
      <h2 className="contact-cta-title" id="contact-cta-title">
        {title}
      </h2>
      <p className="contact-cta-copy">{copy}</p>
      <div className="cta-links">
        <a className="button" href="https://savvycal.com/nateberkopec/join-the-retainer">
          Book a call
        </a>
        <span className="cta-separator" aria-hidden="true">
          |
        </span>
        <a className="contact-cta-email" href="mailto:nate.berkopec+sales@speedshop.co">
          Email us instead
        </a>
      </div>
    </section>
  );
}

export function WorkLast12Months({
  categories,
  expanded = false,
}: {
  readonly categories: ReadonlyArray<TrackRecordWork>;
  readonly expanded?: boolean;
}) {
  return (
    <div className={`work-categories${expanded ? ' work-categories-expanded' : ''}`}>
      {categories.map((category, idx) => (
        <div className="work-category" key={category.name}>
          <span className="work-count">{category.count}</span>
          <span className="work-name">{category.name}</span>
          <span className="work-track">
            <span style={{ width: `${category.percent}%` }} />
          </span>
          {expanded ? (
            <>
              <p className="work-description">{category.description}</p>
              <dl className="work-types">
                {category.types.map((t) => (
                  <>
                    <dt key={`${t.label}-dt`}>{t.label}</dt>
                    <dd key={`${t.label}-dd`}>{t.description}</dd>
                  </>
                ))}
              </dl>
            </>
          ) : (
            <p className="work-includes">
              Includes{' '}
              {category.types.map((t, i) => (
                <span key={t.phrase}>
                  <span
                    className="work-term"
                    tabIndex={0}
                    aria-describedby={`work-tip-${idx + 1}-${i + 1}`}
                  >
                    {t.phrase}
                    <span
                      className="work-tip"
                      id={`work-tip-${idx + 1}-${i + 1}`}
                      role="tooltip"
                    >
                      {t.description}
                    </span>
                  </span>
                  {i < category.types.length - 1 ? ', ' : ''}
                </span>
              ))}
              .
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

export function MailchimpForm({ onSubmit }: { readonly onSubmit?: () => void } = {}) {
  return (
    <form
      className="mailchimp validate"
      action="https://nateberkopec.us11.list-manage.com/subscribe/post?u=1aa0f43522f6d9ef96d1c5d6f&id=840412962b"
      method="post"
      name="mc-embedded-subscribe-form"
      target="_blank"
      onSubmit={onSubmit}
      style={{ width: '100%' }}
    >
      <input
        type="email"
        aria-label="Your email address"
        defaultValue=""
        name="EMAIL"
        className="email"
        placeholder="yourawesomeemail@cool.com"
        required
        autoComplete="email"
      />
      <div style={{ position: 'absolute', left: '-5000px' }} aria-hidden="true">
        <input
          type="text"
          name="b_1aa0f43522f6d9ef96d1c5d6f_840412962b"
          tabIndex={-1}
          defaultValue=""
          autoComplete="off"
        />
      </div>
      <input
        type="submit"
        style={{ padding: '0 1rem' }}
        value="SUBSCRIBE!"
        name="subscribe"
        className="button"
      />
    </form>
  );
}

export function Mailing() {
  return (
    <>
      <div className="row">
        <div className="column">
          <h2>Want a faster website?</h2>
        </div>
      </div>
      <div className="row">
        <div className="column column-50 column-collapsible">
          <p>
            I&apos;m Nate Berkopec (
            <a target="_blank" rel="noreferrer" href="https://twitter.com/nateberkopec">
              @nateberkopec
            </a>
            ). I write online about web performance from a full-stack developer&apos;s perspective.
            I primarily write about frontend performance and Ruby backends. If you liked this
            article and want to hear about the next one, click below. I don&apos;t spam -
            you&apos;ll receive about 1 email per week. It&apos;s all low-key, straight from me.
          </p>
          <MailchimpForm />
        </div>
        <div className="column column-50 column-collapsible">
          <ContactCta />
        </div>
      </div>
    </>
  );
}

export function Cgrp() {
  return (
    <>
      <div className="row">
        <div className="column">
          <h2>Products from Speedshop</h2>
        </div>
      </div>
      <div style={{ marginBottom: '2rem' }} className="row">
        <div className="column column-50 column-collapsible">
          <p>
            <b>The Complete Guide to Rails Performance</b> is a full-stack performance book that
            gives you the tools to make Ruby on Rails applications faster, more scalable, and
            simpler to maintain.
          </p>
          <a
            className="button"
            style={{ width: '100%', fontFamily: 'Helvetica Neue,Helvetica,Arial', fontSize: '2rem' }}
            href="https://www.railsspeed.com/"
          >
            Learn more
          </a>
        </div>
        <div className="column column-50 no-mobile">
          <img
            src="/assets/img/coursestuff.jpg"
            alt="The Complete Guide to Rails Performance course materials"
            width={550}
            height={200}
            loading="lazy"
            decoding="async"
          />
        </div>
      </div>
    </>
  );
}
