# Speedshop

Use `package.json` scripts to build, lint, and test. All site colors must come from the semantic tokens in `assets/css/partials/palette.css` (enforced by `npm run lint`); do not add raw colors or unapproved palette tokens. CI runs a fail-closed visual diff gate against `master`. If visual changes are intentional, add the `visual-change` label and include all relevant before/after screenshots (up to five pairs) in the PR description; CI requires at least one image in the PR description to opt out.
