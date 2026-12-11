import type { RpwSuccessRouteData } from '../routes';
import { WordmarkSvg } from '../components';

export default function RpwSuccessPage({ data: _data }: { readonly data: RpwSuccessRouteData }) {
  return (
    <div className="container rpw-success-page">
      <div className="row" style={{ marginTop: '3rem' }}>
        <div className="column" style={{ textAlign: 'center' }}>
          <WordmarkSvg />
          <h1>Welcome to the Workshop!</h1>
          <h2>Check your email for your license key(s).</h2>
          <p>In the meantime, you should:</p>
          <code>$ gem install rpw &amp;&amp; rpw start</code>
          <p>... to get started.</p>
        </div>
      </div>
    </div>
  );
}
