# What Snow Globe costs

Short answer: nothing runs on the AYON server, and the page adapts to the machine that draws it.

## The server

Nothing runs on the server: no service, no background task, no database. The page reads AYON
with the connected user's own session, so everyone sees only the projects they may access.

- Picking folders in AYON's tree (and opening the tab with some picked): 1 small request for their paths, once per pick.
- Opening the tab: 1 request for the project, its task types and the colours of its
  statuses, and the 3D models:
  one file of 3.8 MB for the base pack, and one small file per Rodin piece (about 10 MB in all).
  Over HTTPS (or on localhost) the page keeps those files in the browser and asks
  for them again only when the addon is updated; over plain HTTP the browser fetches them again on most visits.
- Then: 8 requests, up to 10 when publishes are linked through their workfiles: the project's statuses, the
  server's version, the day's versions and their links, the 300 latest versions and their links (which workshop
  feeds which), the workfiles, and a count. The count is of the versions
  each workshop published before the day, without reading any (about 0.1 s for 1200 versions); a day or
  week too long to be told whole asks for that count once more.
- Live: two or three small requests per batch of publishes, at most every two seconds per open tab.
- While the tab is open: 1 small request every five minutes for the 200 workfiles saved last (who works where), and
  the picture of each version shown on the review screen, once: its thumbnail, else its reviewable's (1 to 3 requests),
  else its folder's, asked once per folder. A version AYON says has neither is not asked for them.
- The studio's name and the applications' icons: 2 small requests, once per page, then one small picture per
  application shown. The studio's logo and login picture, for the plaque: asked only when the server's settings name them.
- Replaying the last day or week: the versions of that span and their links, and the count to date; the project's rules are
  asked once per page.
- When AYON does not answer: one request per open tab after five seconds, then twice as long after each failure, up to a minute.
- A showcase: nothing more than the tab open.
- Reading a ledger: nothing; the picture of the version picked, once, when the choice rests a quarter of a second. Sending a comment: 1 request.

A snow globe shows at most the 1000 latest publishes of the day.

## The machine

The snow globe is drawn as finely as the machine allows. On opening it reads what draws (the name of the graphics chip,
its limits, the processor's threads, the memory) and takes one of three kinds: high for a graphics card, medium for a
chip shared with the processor, low for an old one, a phone or a browser that draws in software. Then it follows how
fast the screen draws: pictures more than 36 ms apart for a few seconds, and it takes a step down (fewer points, a
coarser picture of the shadows, a lighter lens, less snow, at the last step no director's lamp); a step back up when
there is room, tried again less and less often if it fails. The look stays the same at every step. A page out of sight
draws nothing. A browser without WebGL 2 is told so in place of the snow globe.

To try a kind of machine on another, add `?quality=low` (or `medium`, `high`; `plain` for the snow globe without its
lens, as a machine that cannot keep the lens's film draws it; `none` for the message) to the address of AYON's page,
or keep the word in the browser: `localStorage.setItem('snowglobe-quality', 'low')`. The step then stays. F shows the
frames a second, the points per pixel and the step.
