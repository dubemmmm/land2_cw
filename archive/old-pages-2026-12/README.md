# Old pages, saved December 2026

The Find land page, the plot page and the Briefing as they were before the
redesign of 12 December 2026. Nothing here is loaded by the site: the folder
sits outside `app/`, so Next.js does not route or build it.

| Saved file | What it was |
| --- | --- |
| `app/listings/page.jsx`, `app/listings/FindLandClient.jsx` | Find land, with the to-scale plot drawings and the plot size filter |
| `app/listings/[id]/page.jsx` | The plot page |
| `app/dashboard/page.jsx`, `app/dashboard/BriefingClient.jsx` | The public Briefing, with its scroll-in motion |
| `app/styles/briefing.css` | The Briefing's styles (`bf-`) |
| `app/styles/atlas.css` | The portal frame plus Find land's styles (`fl-`) |

To bring one back, copy it to the same path under the project root and import
its stylesheet in `app/layout.jsx`. The plot page also needs
`app/listings/[id]/PriceSentences.jsx` and `ListingDescription.jsx`, which are
still in place.

Not saved: the two first-draft Find land designs ("Say what you want" and
"The whole market"), which were deleted before this folder was made.
