import type { StatusRouteData } from '../routes';
import { Link } from '../LinkContext';
import { WorkLast12Months } from '../components';

function getMonthsInRange(startStr: string, endStr: string): Array<{ year: number; month: number }> {
  const [sy, sm] = startStr.split('-').map(Number);
  const [ey, em] = endStr.split('-').map(Number);
  const months: Array<{ year: number; month: number }> = [];
  let y = sy;
  let m = sm;
  while (y < ey || (y === ey && m <= em)) {
    months.push({ year: y, month: m });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_HEADERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const STATUS_LABELS = new Map<string, string>([
  ['green', 'SLA met'],
  ['red', 'SLA missed'],
  ['holiday', 'Holiday'],
  ['weekend', 'Weekend'],
  ['future', 'Future'],
  ['unknown', 'No data'],
]);

export default function StatusPage({ data }: { readonly data: StatusRouteData }) {
  const { slaStatus, trackRecord } = data;
  const months = getMonthsInRange(slaStatus.start_date, slaStatus.end_date);

  return (
    <div className="container status-page">
      <div className="row" style={{ marginTop: '3.5rem' }}>
        <div className="column">
          <p className="page-back-home">
            <Link href="/">&larr; Speedshop</Link>
          </p>
          <h1>Response Time Status</h1>
          <p>
            Starting in 2026, Speedshop clients receive guaranteed responses to inquiries according
            to our Service Level Agreement (SLA). This page displays our historical performance in
            meeting those SLAs.
          </p>
          <p>
            <b>Policy: </b>
            {slaStatus.sla_policy}
          </p>

          <div className="performance-stats">
            <div className="stat">
              <span
                className={`stat-value${slaStatus.performance.last_30_days < 99 ? ' stat-bad' : ''}`}
              >
                {slaStatus.performance.last_30_days}%
              </span>
              <span className="stat-label">Last 30 days</span>
            </div>
            <div className="stat">
              <span
                className={`stat-value${slaStatus.performance.last_90_days < 99 ? ' stat-bad' : ''}`}
              >
                {slaStatus.performance.last_90_days}%
              </span>
              <span className="stat-label">Last 90 days</span>
            </div>
          </div>

          <div className="status-legend">
            <span className="legend-item">
              <span className="status-cell green" /> SLA Met
            </span>
            <span className="legend-item">
              <span className="status-cell red" /> SLA Missed
            </span>
            <span className="legend-item">
              <span className="status-cell holiday" /> Holiday
            </span>
            <span className="legend-item">
              <span className="status-cell weekend" /> Weekend
            </span>
            <span className="legend-item">
              <span className="status-cell future" /> Future
            </span>
          </div>

          <h2 className="sr-only">Daily SLA Calendar</h2>
          <div className="status-calendar" id="status-calendar">
            {months.map(({ year, month }) => {
              const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
              const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
              return (
                <div className="calendar-month" key={`${year}-${month}`}>
                  <h3>
                    {MONTH_NAMES[month - 1]} {year}
                  </h3>
                  <div className="calendar-grid">
                    {DAY_HEADERS.map((d, i) => (
                      <div className="day-header" key={i} aria-hidden="true">
                        {d}
                      </div>
                    ))}
                    {Array.from({ length: firstDow }, (_, i) => (
                      <div key={`pad-${i}`} aria-hidden="true" />
                    ))}
                    {Array.from({ length: daysInMonth }, (_, i) => {
                      const day = i + 1;
                      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                      const status = slaStatus.days[dateStr] || 'unknown';
                      const statusLabel = STATUS_LABELS.get(status) ?? status;
                      return (
                        <div
                          key={dateStr}
                          className={`status-cell ${status}`}
                          role="img"
                          aria-label={`${dateStr}: ${statusLabel}`}
                          title={`${dateStr}: ${statusLabel}`}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="status-section sla-histogram-section">
            <h2>Hours Until Reply</h2>
            <p>
              I clear my inbox to zero once per day and track the time this occurs. The chart below
              graphs the time between inbox zero events, and so represents the worst possible reply
              latency you could have received that day. Often I respond faster than this, but I
              don&apos;t track individual replies (yet). Business hours are 5:00-13:00 Japan time;
              weekends and Japanese holidays excluded.
            </p>
            <object
              className="sla-histogram"
              data="/assets/generated/sla-reply-histogram.svg"
              type="image/svg+xml"
              width={900}
              height={420}
              aria-label="Histogram of business hours until reply with p50, p75, p95, p99, and 24-hour SLA lines"
            >
              <img
                src="/assets/generated/sla-reply-histogram.svg"
                alt="Histogram of business hours until reply with p50, p75, p95, p99, and 24-hour SLA lines"
                width={900}
                height={420}
                loading="lazy"
                decoding="async"
              />
            </object>
          </div>

          <div className="status-section">
            <h2>Client work, last 12 months</h2>
            <p>
              Across every Speedshop client in the last 12 months: <b>{trackRecord.work_total}</b>{' '}
              logged pieces of work.
            </p>
            <WorkLast12Months categories={trackRecord.work_last_12_months} />
          </div>

          <p className="status-updated">Last updated: {slaStatus.generated_at}</p>

          <div className="status-section">
            <h2>Japanese Holiday Calendar</h2>
            <p>
              For your convenience, you may use this .ics calendar to get add Japanese holidays to
              your calendar app.
            </p>
            <p>
              <a href="/holidays.ics" className="button">
                Download ICS Calendar
              </a>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
