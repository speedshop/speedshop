// Business card content negotiation ported from workers/worker.js,
// served directly from Workers Static Assets (/_card/...) with zero S3 dependency.

const FORMATS: Record<string, { ext: string | null; type: string }> = {
  json: { ext: 'json', type: 'application/json' },
  html: { ext: 'html', type: 'text/html' },
  vcard: { ext: 'vcf', type: 'text/vcard' },
  xml: { ext: 'xml', type: 'application/xml' },
  yaml: { ext: 'yaml', type: 'application/x-yaml' },
  qrcode: { ext: 'svg', type: 'image/svg+xml' },
  jpeg: { ext: 'jpeg', type: 'image/jpeg' },
  wav: { ext: 'wav', type: 'audio/wav' },
  help: { ext: null, type: 'text/plain' },
  default: { ext: 'txt', type: 'text/plain' },
};

const EXTENSION_FORMATS: Record<string, string> = {
  json: 'json',
  html: 'html',
  vcf: 'vcard',
  xml: 'xml',
  yaml: 'yaml',
  yml: 'yaml',
  svg: 'qrcode',
  jpeg: 'jpeg',
  jpg: 'jpeg',
  wav: 'wav',
  txt: 'default',
};

const PEOPLE: Record<string, { name: string; path: string }> = {
  nate: { name: 'Nate', path: '_card' },
  yuki: { name: 'Yuki', path: '_card/yuki' },
};

const DEFAULT_PERSON = 'nate';
const COMMON_HEADERS: Record<string, string> = {
  'Cache-Control': 'public, max-age=3600',
  Vary: 'Accept',
};

function parseCardRoute(pathname: string) {
  const match = pathname.match(/^\/card(?:\/([^/.]+))?(?:\.([a-z0-9]+))?\/?$/i);
  if (!match) return null;

  let person = (match[1] || DEFAULT_PERSON).toLowerCase();
  const extension = match[2]?.toLowerCase();
  if (person === 'card' && extension) person = DEFAULT_PERSON;
  if (!PEOPLE[person]) return { person, formatFromExtension: null, validPerson: false };

  return {
    person,
    formatFromExtension: extension ? EXTENSION_FORMATS[extension] ?? null : null,
    validPerson: true,
  };
}

function determineFormat(request: Request, formatFromExtension: string | null): string {
  const formatParam = new URL(request.url).searchParams.get('format');
  const accept = request.headers.get('Accept') || '';

  if (formatParam && FORMATS[formatParam]) return formatParam;
  if (formatFromExtension) return formatFromExtension;
  if (accept.includes('application/json')) return 'json';
  if (accept.includes('text/html')) return 'html';
  if (accept.includes('text/vcard') || accept.includes('text/x-vcard')) return 'vcard';
  if (accept.includes('application/xml')) return 'xml';
  if (accept.includes('application/x-yaml') || accept.includes('text/yaml')) return 'yaml';
  if (accept.includes('image/svg+xml')) return 'qrcode';
  if (accept.includes('image/jpeg')) return 'jpeg';
  if (accept.includes('audio/wav')) return 'wav';
  return 'default';
}

export async function handleCardRoute(request: Request, assets: Fetcher): Promise<Response | null> {
  const url = new URL(request.url);
  const route = parseCardRoute(url.pathname);
  if (!route) return null;

  if (!route.validPerson) {
    return new Response(`Unknown business card: ${route.person}`, {
      status: 404,
      headers: { ...COMMON_HEADERS, 'Content-Type': 'text/plain' },
    });
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...COMMON_HEADERS,
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Accept',
        'Access-Control-Max-Age': '86400',
        Accept:
          'application/json, text/html, text/vcard, text/x-vcard, application/xml, application/x-yaml, text/yaml, image/svg+xml, image/jpeg, audio/wav, text/plain',
      },
    });
  }

  const format = determineFormat(request, route.formatFromExtension);
  if (format === 'help') {
    return new Response(
      `Available people:\n/card                 (Nate)\n/card/yuki            (Yuki)\n\nAvailable formats:\n/card                 (text)\n/card?format=json     (JSON)\n/card?format=html     (HTML)\n/card?format=vcard    (vCard)\n/card?format=wav      (Audio)\n/card?format=qrcode   (SVG)\n/card?format=xml      (XML)\n/card?format=yaml     (YAML)\n\nExtensions also work:\n/card.vcf\n/card/yuki.vcf`,
      { headers: { ...COMMON_HEADERS, 'Content-Type': 'text/plain' } }
    );
  }

  const { ext, type } = FORMATS[format];
  const assetUrl = new URL(`/${PEOPLE[route.person].path}/card.${ext}`, url.origin);
  const assetRes = await assets.fetch(new Request(assetUrl, { method: 'GET' }));
  if (!assetRes.ok) {
    return new Response(
      `Error loading ${PEOPLE[route.person].name}'s business card format (${format})`,
      { status: 500, headers: { ...COMMON_HEADERS, 'Content-Type': 'text/plain' } }
    );
  }

  const headers: Record<string, string> = {
    ...COMMON_HEADERS,
    'Content-Type': type,
  };
  if (format === 'wav') {
    headers['Content-Encoding'] = 'identity';
    headers['Accept-Ranges'] = 'bytes';
  }

  return new Response(assetRes.body, { headers });
}
