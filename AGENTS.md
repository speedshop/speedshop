# Speedshop

Use `package.json` scripts to build, lint, and test. All site colors must come from the semantic tokens in `assets/css/partials/palette.css` (enforced by `npm run lint`); do not add raw colors or unapproved palette tokens. CI runs a fail-closed visual diff gate against `master`; add the `visual-change` label to a PR if visual changes are intentional.
