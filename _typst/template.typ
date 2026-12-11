// Speedshop editorial PDF template for Typst.
// Uses system sans-serif stack (no bundled font files required).

#let speedshop-post(
  title: "",
  date: "",
  readtime: "",
  summary: "",
  url: "",
  body,
) = {
  // Colors aligned with assets/css/partials/palette.css (light mode)
  let accent = rgb("#0000ee")
  let ink = rgb("#000000")
  let muted = rgb("#595959")
  let rule-color = rgb("#d4d4d4")
  let border-strong = rgb("#767676")
  let surface = rgb("#f2f2f2")

  set document(
    title: title,
    author: "Nate Berkopec",
  )

  set page(
    paper: "us-letter",
    margin: (x: 0.9in, top: 0.95in, bottom: 0.9in),
    header: context {
      if counter(page).get().first() > 1 {
        set text(size: 8.5pt, fill: muted)
        grid(
          columns: (1fr, auto),
          align: (left, right),
          gutter: 1em,
          [#title],
          [#link("https://www.speedshop.co")[speedshop.co]],
        )
        v(-0.55em)
        line(length: 100%, stroke: 0.5pt + rule-color)
      }
    },
    footer: context {
      set text(size: 8.5pt, fill: muted)
      line(length: 100%, stroke: 0.5pt + rule-color)
      v(-0.45em)
      grid(
        columns: (1fr, auto),
        align: (left, right),
        [Nate Berkopec · Speedshop],
        [#counter(page).display("1 / 1", both: true)],
      )
    },
  )

  set text(
    font: (
      "Inter",
      "Roboto",
      "Helvetica Neue",
      "Arial Nova",
      "Nimbus Sans",
      "Arial",
      "Liberation Sans",
      "DejaVu Sans",
    ),
    weight: "regular",
    size: 10.5pt,
    fill: ink,
    lang: "en",
  )

  set par(
    leading: 0.68em,
    spacing: 1.05em,
    justify: false,
  )

  // Headings: sticky to prevent orphans at page breaks
  show heading: set block(sticky: true)
  show heading.where(level: 1): it => {
    v(1.1em, weak: true)
    set text(size: 15.5pt, weight: "bold", fill: ink)
    block(below: 0.6em, it.body)
  }
  show heading.where(level: 2): it => {
    v(1.25em, weak: true)
    set text(size: 13.5pt, weight: "bold", fill: ink)
    block(below: 0.55em, it.body)
  }
  show heading.where(level: 3): it => {
    v(1.05em, weak: true)
    set text(size: 11.5pt, weight: "bold", fill: ink)
    block(below: 0.55em, it.body)
  }
  show heading.where(level: 4): it => {
    v(0.85em, weak: true)
    set text(size: 10.5pt, weight: "bold", fill: muted)
    block(below: 0.4em, it.body)
  }

  // Links
  show link: it => text(fill: accent, it)

  // Inline code
  show raw.where(block: false): it => box(
    fill: surface,
    inset: (x: 3.5pt, y: 0pt),
    outset: (y: 2pt),
    radius: 2pt,
    text(size: 9pt, it),
  )

  // Fenced code blocks (Speedshop left accent bar)
  show raw.where(block: true): it => block(
    width: 100%,
    fill: surface,
    stroke: (left: 2.5pt + accent, rest: 0.5pt + rule-color),
    inset: (x: 10pt, y: 8pt),
    radius: (right: 3pt),
    breakable: true,
    {
      set par(leading: 0.52em)
      set text(size: 8.5pt)
      it
    },
  )

  // Blockquotes
  show quote.where(block: true): it => block(
    width: 100%,
    stroke: (left: 2.5pt + rule-color),
    inset: (left: 11pt, y: 2pt),
    breakable: true,
    text(fill: muted, style: "italic", it.body),
  )

  // Tables
  set table(
    stroke: (_, y) => if y == 0 {
      (bottom: 1pt + border-strong)
    } else {
      (bottom: 0.5pt + rule-color)
    },
    inset: (x: 6pt, y: 5pt),
    fill: (_, y) => if y == 0 { surface } else { none },
  )

  // Lists
  set list(indent: 1em, body-indent: 0.5em, spacing: 0.55em)
  set enum(indent: 1em, body-indent: 0.5em, spacing: 0.55em)

  // Figures
  show figure.caption: it => text(size: 8.5pt, fill: muted, style: "italic", it.body)

  // Footnotes
  set footnote.entry(
    separator: line(length: 30%, stroke: 0.5pt + rule-color),
    gap: 0.5em,
  )
  show footnote.entry: set text(size: 8.5pt, fill: muted)

  // Title header block
  block(width: 100%, below: 1.2em, {
    text(size: 8.5pt, weight: "bold", fill: accent, tracking: 0.08em)[SPEEDSHOP]
    text(size: 8.5pt, fill: muted)[ · Ruby on Rails Performance Consultancy]
    v(0.45em)
    text(size: 21pt, weight: "bold", fill: ink, {
      set par(leading: 0.55em)
      title
    })
    v(0.45em)
    text(size: 9pt, fill: muted)[
      By #strong[Nate Berkopec] (#link("https://twitter.com/nateberkopec")[\@nateberkopec])
      #if date != "" [ · #date]
      #if readtime != "" [ · #readtime]
    ]
    if url != "" {
      linebreak()
      text(size: 8.5pt, fill: muted)[Canonical URL: #link(url)[#url]]
    }
    if summary != "" {
      v(0.75em)
      block(
        width: 100%,
        fill: surface,
        stroke: (left: 2.5pt + accent),
        inset: (x: 10pt, y: 8pt),
        radius: (right: 3pt),
        text(size: 9.5pt, fill: ink)[#strong[Summary: ] #summary],
      )
    }
    v(0.8em)
    line(length: 100%, stroke: 0.75pt + rule-color)
  })

  body
}
