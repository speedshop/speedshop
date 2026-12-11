import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import {
  assertVisualChangeScreenshots,
  findPrDescriptionImages,
  hasPrDescriptionImage,
} from '../../scripts/check-visual-change-screenshots.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');
const scriptPath = path.join(repoRoot, 'scripts/check-visual-change-screenshots.mjs');

describe('Visual-change PRs must include at least one screenshot in their description', () => {
  it('accepts inline Markdown images including GitHub user-attachment URLs without extensions', () => {
    const body = `
## Evidence
<details>
  <summary>Before</summary>
  ![Before](https://github.com/user-attachments/assets/12345678-1234-1234-1234-123456789abc)
</details>
<details>
  <summary>After</summary>
  ![After](https://github.com/user-attachments/assets/abcdefab-abcd-abcd-abcd-abcdefabcdef "After")
</details>
`;
    assert.equal(hasPrDescriptionImage(body), true);
    assert.equal(findPrDescriptionImages(body).length, 2);
  });

  it('accepts angle-bracket and linked Markdown images', () => {
    assert.equal(
      hasPrDescriptionImage('![shot](<https://example.com/my shot.png>)'),
      true
    );
    assert.equal(
      hasPrDescriptionImage('[![Before](https://example.com/before.png)](https://example.com)'),
      true
    );
  });

  it('accepts HTML img tags (single-line, multiline, single-quoted, inside picture/details)', () => {
    const githubImg =
      '<img width="1280" height="800" alt="image" src="https://github.com/user-attachments/assets/abc-123" />';
    assert.equal(hasPrDescriptionImage(githubImg), true);

    const multilineImg = `<picture>
  <img
    alt='After'
    src='https://example.com/after.webp'
  >
</picture>`;
    assert.equal(hasPrDescriptionImage(multilineImg), true);
  });

  it('accepts reference-style Markdown images', () => {
    const body = `
![Before][before-shot]
![After][]

[before-shot]: https://example.com/before.png
[after]: https://example.com/after.png
`;
    assert.deepEqual(findPrDescriptionImages(body), [
      'https://example.com/before.png',
      'https://example.com/after.png',
    ]);
  });

  it('rejects empty bodies, plain links, relative paths, and data URIs', () => {
    assert.equal(hasPrDescriptionImage(''), false);
    assert.equal(hasPrDescriptionImage('   \n\n  '), false);
    assert.equal(hasPrDescriptionImage('See [screenshot](https://example.com/shot.png)'), false);
    assert.equal(hasPrDescriptionImage('![local](/tmp/before.png)'), false);
    assert.equal(hasPrDescriptionImage('![local](./before.png)'), false);
    assert.equal(hasPrDescriptionImage('![inline](data:image/png;base64,AAAA)'), false);
    assert.equal(hasPrDescriptionImage('<img alt="empty" src="">'), false);
  });

  it('ignores images inside HTML comments, fenced code blocks, and inline code', () => {
    const body = `
<!-- ![commented](https://example.com/comment.png) -->
<!-- <img src="https://example.com/comment-tag.png"> -->

\`\`\`markdown
![fenced](https://example.com/fenced.png)
<img src="https://example.com/fenced-tag.png" />
\`\`\`

~~~html
<img src="https://example.com/tilde-fenced.png" />
~~~

Use \`![alt](https://example.com/inline.png)\` or \`<img src="https://example.com/inline.png">\`.
`;
    assert.equal(hasPrDescriptionImage(body), false);
    assert.equal(assertVisualChangeScreenshots(body).ok, false);
  });

  it('CLI exits 0 when PR_BODY has an image and exits 1 when it does not', () => {
    const okOut = execFileSync(process.execPath, [scriptPath], {
      env: {
        ...process.env,
        PR_BODY: '![Before](https://github.com/user-attachments/assets/abc-123)',
      },
      encoding: 'utf8',
    });
    assert.match(okOut, /found 1 image/);

    const failRun = spawnSync(process.execPath, [scriptPath], {
      env: {
        ...process.env,
        PR_BODY: 'Changed padding on homepage.',
      },
      encoding: 'utf8',
    });
    assert.equal(failRun.status, 1);
    assert.match(failRun.stderr, /requires at least one screenshot image/);
  });
});
