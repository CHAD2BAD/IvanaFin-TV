# Changes

## IvanaFin 2.0 - a new app

IvanaFin for Samsung and LG has been written again from scratch. Up to 1.2.2 it was Jellyfin's own web
client with IvanaFin's pages on top; 2.0 is a TV app of its own that talks to your Jellyfin server directly.

- **Much faster:** it starts in a moment, pages open at once and the remote never waits.
- **Sign in with Quick Connect** (approve a code from your phone), and switch between people under
  Settings > Who's watching.
- **New player:** audio and subtitle tracks, video quality, playback speed, picture shape, skip previews,
  skip intro / credits and Up next, all from the remote.
- **SyncPlay** (watch together) and control from Jellyfin on your phone.
- **Settings in the app:** library tiles, Games tile, audio and subtitle languages, subtitle size / look /
  position, skip times, video quality.
- Pages fade in softly.
- Same look as before: big-tile home, full-screen film and show pages, Music, Discover and the Star Wars extras.

2.0 has its own app id, so it installs **next to** IvanaFin 1.x. When it works for you, uninstall the old one.
The Jellyfin web version is unchanged (it stays on the 1.x design).


## IvanaFin 1.2.2 - what's new

Faster, smoother TV apps after a round of speed testing on a real Samsung TV, plus music that wouldn't play on Samsung.

### Samsung
- Music in FLAC now plays - it stayed silent at 0:00 while showing as playing. The server converts those songs for the TV.

### Samsung and LG
- Much faster start-up: the app is ready about twice as fast and responds to the remote sooner.
- Opening a film no longer flashes the plain Jellyfin page first, and the film page appears sooner.
- Libraries: the sort and filter icons no longer flash up, and posters are sharp straight away when you come Back.
- Music opens straight to its Home - no plain Jellyfin Music page and no black screen.
- Discover and Music start loading while their button is selected, so they open almost at once.
- Star Wars: the library is in timeline order from the first moment (it used to jump into place).
- Show and film pages: Play is selected from the moment the page appears.
- Film pages: Down from the buttons goes straight to Cast & Crew, and the picture darkens behind it at once and smoothly.
- Music: the playing song keeps its moving bars when selected.

### All clients
- Film pages: the description is plain text (it no longer opens a window with the same text).
- Shows: the Rotten Tomatoes score is there straight away on later visits.
- Music Search: the Browse all tiles no longer show the same cover twice.

## IvanaFin 1.2.1 - what's new

Fixes from a round of testing on the TV apps (a real Samsung TV, Fire TV and LG).

### Fire TV
- Music: holding OK on an "Up next" song opens Move up / Move down / Remove with the first button selected (nothing was selected before, and pressing Down lost the selection).
- Music: "Go to artist" and "Go to album" in an album's "..." menu stay inside Music - Back returns to the album and the mini player stays.
- Music: "Play next" on an album, artist or playlist now queues its songs after the current one (it added a broken entry before).
- Buttons that can't be used right now (such as "No trailers") show a clear white ring when selected.
- Discover: genre tile names are white with a shadow, easier to read.

### Web
- No welcome screen any more - Home appears as soon as it's ready (the welcome screen held it back for 5 seconds).
- The plain Jellyfin Home no longer flashes up for a moment before the IvanaFin Home.

### All clients
- Star Wars: the "Order" button (Release date / Star Wars timeline) is centred at the top.

## IvanaFin 1.2.0 - what's new

A round of testing focused on the Samsung app (on a real Samsung TV), plus faster start-up on the TVs.

### Samsung and LG
- Home appears straight away when the app starts - the plain Jellyfin menu no longer shows first.
- Home tile pictures no longer change a second after you come back to Home (they change while you're away).
- Video player: the remote's Pause key now pauses (only Play/Pause did before).
- Video player: the selected button has a white ring like the rest of IvanaFin, the selected time bar shows a bigger knob, and Up / Down move between the time bar and Play/Pause.
- Pressing Back while a film or episode is still starting cancels it and stays on its page (it used to leave the page while the player opened anyway).
- Episodes show their number and name under the show logo in the player.
- Person pages and the Jellyfin Enhanced settings window now have something selected when they open.
- Settings no longer tell you to reload the web client.
- The Search box says what it searches, and "No results" tells you when the filter is hiding some kinds.
- Discover search: Down from the box goes to the first result.
- A film opened from Search starts at the top of its page; a show opened again from its library starts at the top (Back from the player still returns to the episode).
- Music: Back from a search result goes to the search box (your text is kept), Back again to Music Home with Search selected.
- Music: the song "..." button has a white ring when selected; a playing album's name stays readable on its Home card.

### All clients
- Film pages show Resume straight after you stop a film (they could still say Play).
- Tip: Jellyfin only saves a resume point after 5% of a film. To resume after a few minutes, lower "Minimum resume percentage" in Jellyfin's Dashboard > Playback > Resume.

### Fire TV
- Home tile pictures no longer change in front of you after a quick Back.

## IvanaFin 1.1.0 - what's new

Three rounds of testing on every client (Fire TV, Samsung, LG and Jellyfin web) since 1.0.0. Everything found has been fixed.

### Ratings
- The star rating is now the TMDB rating everywhere: Discover, Discover title pages, film pages and show pages all show the same number.
- The Rotten Tomatoes score with the tomato symbol is shown next to it on Discover, on Discover title pages and on show pages (film pages already had it).
- Discover's header now uses each title's up-to-date rating (it could differ from the title page before).
- Discover shows the Rotten Tomatoes score at the same time as the rest of the line (it used to appear a moment later).

### Discover
- A title marked "available" that is no longer in your library opens its Discover page instead of an error page (Fire TV).
- Fire TV: Back from a title opened from "Recommended" puts the right background picture back.
- Fire TV: the Discover search and the main Search results can always be reached with the remote after typing.
- Fire TV: Back from Discover selects the Discover button on Home (it selected Search).
- Up from the Discover search box goes to the tabs (Fire TV).
- Search results no longer show through under the Discover search box, and long header text ends cleanly with "..." (web).

### Music
- Searching an artist now also lists their albums and songs (before, only the artist was found).
- A song started from Music Search queues the rest of its album, so Next and Up next work.
- Fire TV: the search box keeps its text with its results after Back.
- Back from Now Playing selects the song that is playing now.
- Next and Previous while paused start the song (Fire TV).
- Up next rows use the full width, with song lengths at the right like album lists.
- Song menu (hold OK) has Go to album and Go to artist (Fire TV).
- The Lyrics button shows a dot while lyrics are on.
- The Home / Search / Your Library tabs stay readable over bright artist photos; artist photos are darker under the tabs.
- Your Library: the selected tab is readable on web; LG: Down from the tabs goes to the first album.
- "Mixtapes Mix" name no longer wraps.
- Play, Pause, Stop, Fast forward and Rewind remote keys work in Music on Samsung and LG.
- Play next has its own icon in menus (Fire TV).

### Films, shows and Star Wars
- Show pages: the line under each episode (length, rating, "Ends at") lines up across a row (web, Samsung, LG).
- Show pages remember the season you picked; on Fire TV the Season button stays selected after picking a season.
- Episode ratings use the gold star; Cast & Crew lines up with the episodes.
- Selected posters in film/show page rows are no longer cut off at the top.
- Star Wars: Down from the Order button goes to the first poster (Samsung, LG).
- Picture-based (PGS) subtitles show straight away again (the server burns them in).
- Web player: clicking the hidden Back arrow brings the controls back instead of pausing.

### Samsung TV
- Text boxes (Search, Discover search, sign-in) no longer pop the on-screen keyboard just by being selected - press OK to type, Up/Down move on.
- Search result names line up with their posters.

### Jellyfin web
- Phone-sized screens (the Jellyfin phone app) get a phone layout on film, show, library and Music pages.

### Fire TV
- Settings > Home Screen Libraries: the selected row no longer grows under the arrow buttons.
