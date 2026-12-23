# IvanaFin for Samsung, LG, Android TV / Fire TV and Jellyfin web

<p align="center"><img src="cat.jpg" width="240" alt="Ivana"><br><sub>Ivana thanks you for downloading</sub></p>

IvanaFin is a [Jellyfin](https://jellyfin.org) app for **Samsung** (Tizen) and **LG** (webOS) smart TVs and
for **Android TV, Google TV and Fire TV**, with its own look: a big-tile home screen, full-screen film and show pages, a music library in the style of a TV
music app, and extras for Star Wars films and shows. It works with **any Jellyfin server**, and nothing needs
to be installed on the server.

IvanaFin is written for TVs and talks to your Jellyfin server directly (no web page underneath), so it
starts quickly and responds at once to the remote.

There is also an IvanaFin look for Jellyfin in a browser (see [Jellyfin web](#jellyfin-web)).

**New to all this? There are step-by-step guides with pictures:**

1. No Jellyfin server yet? Start with **[Set up the PC](https://chad2bad.github.io/IvanaFin-TV/guide/server.html)**: Jellyfin on a Windows PC, Seerr and everything Discover needs.
2. Then the guide for your TV: **[Fire TV / Google TV](https://chad2bad.github.io/IvanaFin-TV/guide/android.html)** · **[Samsung](https://chad2bad.github.io/IvanaFin-TV/guide/samsung.html)** · **[LG](https://chad2bad.github.io/IvanaFin-TV/guide/lg.html)**.

> **Status:** the Samsung app runs every day on the author's Samsung S90D (Tizen 9). The LG app is the same
> code and has been tested on LG's webOS TV 26 simulator, not yet on a real LG TV. The Android app is the same code with Android's own
> video player behind it; it is new, and was tested on a Fire TV Stick 4K Max and the Android TV emulator. If something doesn't work
> on your TV, please [open an issue](../../issues).

**Contents:** [What you get](#what-you-get) · [Install with an AI assistant](#install-with-an-ai-assistant) · [Install on Samsung](#install-on-samsung) ·
[Install on LG](#install-on-lg) · [Install on Android TV / Fire TV](#install-on-android-tv--fire-tv) · [Games needs Moonlight](#games-needs-moonlight) ·
[Discover](#discover-find-it-request-it-watch-it) ·
[Jellyfin web](#jellyfin-web) · [Build it yourself](#build-it-yourself)

## What you get

<p align="center"><img src="images/home.jpg" width="720" alt="IvanaFin home screen: Search, Discover, SyncPlay and Settings above four big tiles - Movies, TV, Songs and Games"><br><sub>The home screen</sub></p>

- **Sign in with Quick Connect:** type your server's address, then approve the code from Jellyfin on your
  phone or computer (*profile > Quick Connect*). Quick Connect must be switched on in *Dashboard > General*.
  More people can be added under **Settings > Who's watching**.
- **Home:** big tiles for your libraries, each showing a picture from that library. The first time, IvanaFin
  shows your biggest Movies, Shows and Music library, and **Games**. Choose
  the tiles under **Settings > Library tiles** (or Jellyfin's *Settings > Home*: the library order and the
  *Display in My Media* ticks) - this is saved on your server, so it is the same on every TV.
- **Film and show pages** in full screen, with seasons and episodes, cast (and each actor's page), chapters and
  More Like This. Pages fade in softly.
- **The player:** audio and subtitle tracks, video quality, playback speed, picture shape, skip previews
  (where your server makes trickplay pictures), skip intro / credits, the next episode, and subtitle size,
  look and position in **Settings**.
- **On Android TV / Fire TV** the video player also plays DTS and TrueHD sound and Blu-ray `.m2ts` files directly, shows
  Blu-ray picture subtitles, and reads text subtitles straight from the film, so they appear at once.
- **Music:** home, albums, artists, playlists, search and a Now Playing screen; music keeps playing while you
  browse.
- **Games:** plays the games on your PC on the TV, through the free Moonlight app - **needs Moonlight and Sunshine set
  up first** (see [Games needs Moonlight](#games-needs-moonlight)). Don't want it? Switch it off under **Settings >
  Games tile**.
- **Star Wars extras** for the official films and shows (matched by their TMDB id): Featured Planets,
  Characters and Starships rows with a card for each, the in-universe year, the opening crawl and
  "In Story Order".
- **Search**, **SyncPlay** (watch together with other Jellyfin apps), and control from Jellyfin on your phone
  (*cast* to the TV).
- **Discover:** browse and request films and shows from the TV ([see pictures](#discover-find-it-request-it-watch-it)) - **needs
  Seerr set up first** ([how](#discover-needs-seerr)).
- The TV remote works throughout: arrows, OK, Back, and Play / Pause / Stop / Rewind / Fast-forward.

<p align="center"><img src="images/film.jpg" width="720" alt="IvanaFin film page for The Empire Strikes Back: the poster art full screen, the title logo, year, rating and a Play button"><br><sub>A film page</sub></p>

## Install with an AI assistant

Using Claude Code, or another assistant that can run commands on your computer? Give it this and answer its questions:

> Install IvanaFin for me from https://github.com/CHAD2BAD/IvanaFin-TV - follow "Install with an AI assistant" in the README.

<details>
<summary><b>Steps for the assistant</b></summary>

**1. Ask first**

- Which one: **Samsung TV**, **LG TV**, **Android TV / Google TV / Fire TV**, or **Jellyfin in a browser**? They are separate
  installs; do only what the person asks for.
- The TV's IP address (in the TV's network settings), or for the browser version the Jellyfin address, for example
  `http://192.168.1.10:8096`. The computer and the TV must be on the same network.

**2. Rules**

- Steps marked **Person** can't be done from the computer. Say exactly what to press, then wait until they say it's done.
- Never uninstall an app or erase its data to get past an error: that loses the person's sign-in. Show the error and ask.
- Restarting Jellyfin stops whatever anyone is watching: ask first.
- An API key is a password for the whole server: don't print it, and don't write it into files that stay.
- IvanaFin has its own app id on every TV, so the official Jellyfin app can stay.
- Discover and Games are extras with their own setup ([Discover](#discover-needs-seerr), [Games](#games-needs-moonlight)).
  Don't set them up unless asked.

**3a. Android TV / Google TV / Fire TV** - needs [`adb`](https://developer.android.com/tools/releases/platform-tools)

1. **Person:** switch on Developer options - Fire TV: *Settings > My Fire TV > About*, OK on the device name 7 times. Google TV /
   Android TV: *Settings > System > About*, OK on *Android TV OS build* 7 times. Then, in *Developer options*, switch on
   **ADB debugging** (Fire TV) or **USB debugging** / **Wireless debugging** (the others).
2. Download <https://github.com/CHAD2BAD/IvanaFin-TV/releases/latest/download/IvanaFin.apk>, then:

   ```
   adb connect <TV address>:5555
   adb -s <TV address>:5555 install -r IvanaFin.apk
   adb -s <TV address>:5555 shell am start -n com.chad2badfin.app/org.ivanafin.tv.MainActivity
   ```

   **Person:** the TV asks to allow debugging the first time; choose *Always allow*, then connect again. With *Wireless
   debugging* the TV shows its own port and a pairing code: run `adb pair <address>:<pairing port>` first. Use `am start` as above:
   `adb shell monkey` doesn't work on a Fire TV. If the TV is asleep, wake it with
   `adb -s <TV address>:5555 shell input keyevent KEYCODE_WAKEUP`.
3. **Check:** `adb -s <TV address>:5555 shell pm path com.chad2badfin.app` prints a path.
4. When it works, suggest switching debugging off again.

**3b. Samsung** - needs `apps2samsung-cli`, the command-line version of
[Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) (Windows, macOS, Linux): the file `Apps2Samsung.Cli-<version>-<system>`
from its [latest release](https://github.com/Apps2Samsung/Apps2Samsung/releases/latest)

1. **Person:** on the TV open **Apps**, press **1 2 3 4 5** on the remote, switch **Developer mode** on, enter the IP address of *this
   computer* (tell them what it is), and restart the TV.
2. Download <https://github.com/CHAD2BAD/IvanaFin-TV/releases/latest/download/IvanaFin.wgt>, then:

   ```
   apps2samsung-cli tv <TV address>
   apps2samsung-cli install IvanaFin.wgt --tv <TV address> --launch
   ```

   The first command must say `ready`; if not, it says what is missing. **Person:** the first install on a TV opens a Samsung
   account sign-in in the computer's browser, for the certificate that signs the app. Don't use `--allow-remove` or
   `--remove-first`: they erase the app's data.
3. **Check:** `apps2samsung-cli installed --tv <TV address>` lists `IvanaFinTZ.IvanaFin`.

**3c. LG** - needs Node.js and LG's CLI: `npm install -g @webos-tools/cli`

1. **Person:** steps 1 and 2 of [Install on LG](#install-on-lg) (LG account, the Developer Mode app, **Key Server** on). Leave that
   screen open: it shows the passphrase.
2. Download <https://github.com/CHAD2BAD/IvanaFin-TV/releases/latest/download/IvanaFin.ipk>, then add the TV:

   ```
   ares-setup-device --add lgtv --info "host=<TV address>" --info "port=9922" --info "username=prisoner"
   ares-novacom --device lgtv --getkey
   ```

   The second command asks for the passphrase. **Person:** if you can't answer questions in the terminal, they run it themselves.
3. Install and open it:

   ```
   ares-install --device lgtv IvanaFin.ipk
   ares-launch --device lgtv org.ivanafin.app
   ```
4. **Check:** `ares-install --device lgtv --list` shows `org.ivanafin.app`. Tell the person that LG's Developer Mode
   [runs out](#install-on-lg) and has to be extended. IvanaFin hasn't been tried on a real LG TV yet: say so.

**3d. Jellyfin in a browser** - needs PowerShell (part of Windows; [`pwsh`](https://learn.microsoft.com/powershell/scripting/install/installing-powershell)
on macOS / Linux) and an administrator of the server. It changes Jellyfin web for everyone who uses that server: say so first.

1. **Person:** in Jellyfin, **Dashboard > API Keys > +**, name it "IvanaFin", copy the key. If they have a theme in *Dashboard >
   General > Custom CSS*, they should save a copy of it somewhere and remove it there: IvanaFin brings its own (ElegantFin).
2. Download <https://raw.githubusercontent.com/CHAD2BAD/IvanaFin-TV/main/web/install.ps1>. Put the key in the environment variable
   `JELLYFIN_API_KEY` for that command only, so the script asks nothing, and look first:

   ```
   powershell -ExecutionPolicy Bypass -File install.ps1 -Server <Jellyfin address> -Check
   powershell -ExecutionPolicy Bypass -File install.ps1 -Server <Jellyfin address>
   ```

   (`pwsh -File install.ps1 ...` on macOS / Linux.) Exit codes: **0** done, **1** failed (it says why), **2** no API key, **3** Jellyfin
   has to restart before it can go on, **4** `-Check` found it isn't installed.
3. On exit code **3**, ask whether Jellyfin may restart now, then run it again with `-Restart` added. In Docker, start the container
   again if it stops instead of restarting, then run the script once more.
4. **Person, in every browser they use:** *Settings > Display > Display mode* = **Desktop (Legacy)**, save, then reload with
   **Ctrl+F5**. Without this IvanaFin doesn't look right, and it can't be set from the server.
5. **Check:** `-Check` ends with exit code 0, and the person sees IvanaFin after reloading. They can now delete the API key.

**4. Finish**

On a TV, **Person:** open IvanaFin, type the Jellyfin address and approve the Quick Connect code in Jellyfin on a phone or computer
(*profile > Quick Connect*; it must be switched on in *Dashboard > General*). Then report what was installed, what you checked, and
anything that is left for them to do.

</details>

## Install on Samsung

(With pictures: the [Samsung guide](https://chad2bad.github.io/IvanaFin-TV/guide/samsung.html).)

Samsung only installs apps from its store, so this is installed in developer mode with
[Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) (Windows, macOS, Linux), which signs the
app for your TV:

1. Download `IvanaFin.wgt` from [Releases](../../releases).
2. Put the TV in developer mode: open **Apps**, press **1 2 3 4 5** on the remote, switch
   **Developer mode** on and enter your computer's IP address, then restart the TV.
3. Run Apps2Samsung on the computer, pick your TV and choose **Install a file...** with `IvanaFin.wgt`.
4. Open IvanaFin on the TV and sign in to your Jellyfin server.

Or from the command line, with `apps2samsung-cli` from the same releases:
`apps2samsung-cli install IvanaFin.wgt --tv <TV address>`.

IvanaFin installs next to the official Jellyfin app (it has its own app id). To update it, install a newer
`IvanaFin.wgt` the same way.

## Install on LG

(With pictures: the [LG guide](https://chad2bad.github.io/IvanaFin-TV/guide/lg.html).)

LG only installs apps from its store, so IvanaFin is installed with LG's free **Developer Mode**:

1. Make a free account on [LG's developer site](https://webostv.developer.lge.com) (top right: *Sign In* >
   *Create Account*).
2. On the TV, open the **LG Content Store**, search for **Developer Mode**, install it and open it. Sign in
   with that account, switch **Dev Mode Status** on (the TV restarts), open the app again and switch
   **Key Server** on. Leave this screen open: it shows the TV's IP address and a passphrase.
3. On your computer, install [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop/releases)
   (Windows, macOS, Linux). Add your TV with its IP address and the passphrase from step 2.
4. Download `IvanaFin.ipk` from [Releases](../../releases), and in Dev Manager choose
   **Apps > Install** with that file.
5. Open IvanaFin from the TV's app bar and sign in to your Jellyfin server.

> **Developer Mode runs out.** LG gives it 1000 hours (about 41 days) at a time; the Developer Mode app (and Dev
> Manager) shows the time left and has an **Extend** button. Extend it before it runs out: afterwards it can't be. If it runs out, the TV removes apps installed this way
> and you install IvanaFin again. On a rooted TV with the [Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel)
> there is no time limit.

Or from the command line, with LG's CLI (`npm install -g @webos-tools/cli`):
`ares-setup-device` (add the TV), then `ares-install --device <name> IvanaFin.ipk`.

IvanaFin installs next to the official Jellyfin app (it has its own app id). To update it, install a newer
`IvanaFin.ipk` the same way.

## Install on Android TV / Fire TV

(With pictures: the [Fire TV / Google TV guide](https://chad2bad.github.io/IvanaFin-TV/guide/android.html).)

1. On the TV, install **Downloader** (by AFTVnews) from its app store and allow it to install apps:
   - Fire TV: *Settings > My Fire TV > About*, press OK on the device name 7 times, then *Developer options >
     Install unknown apps* > turn on **Downloader**.
   - Google TV / Android TV: *Settings > System > About*, press OK on *Android TV OS build* 7 times, then *Settings >
     Apps > Security & restrictions > Unknown sources* > turn on **Downloader**.
2. Open Downloader and type `chad2bad.github.io/IvanaFin-TV/fire` - it downloads `IvanaFin.apk` from
   [Releases](../../releases).
3. Choose **Install**, open IvanaFin and sign in to your Jellyfin server.

Or from a computer, with ADB debugging switched on in the TV's *Developer options*: `adb connect <TV address>:5555`, then
`adb install -r IvanaFin.apk`.

The same file is for every device (Android 7 or newer). IvanaFin looks here for new versions and says when there is
one; install it under **Settings > Updates** (the first time, the TV asks to allow IvanaFin to install apps).

## Games needs Moonlight

The **Games** tile opens [Moonlight](https://moonlight-stream.org), a free app that shows your PC's games on the TV. The
games run on the PC, so you need two things: **Sunshine** on the PC, and **Moonlight** on the TV. IvanaFin doesn't include
either of them.

**1. On your gaming PC: Sunshine**

1. Download and install [Sunshine](https://github.com/SunshineStream/Sunshine/releases/latest) (on Windows:
   `Sunshine-Windows-AMD64-installer.msi`).
2. On that PC, open `https://localhost:47990` in a browser. The browser warns about the certificate: that is expected here,
   continue. Choose a username and password.
3. Your desktop is there to stream straight away. Add games under **Applications**.

Sunshine's [own guide](https://docs.lizardbyte.dev/projects/sunshine/latest/md_docs_2getting__started.html) has the details,
also for Linux and macOS.

**2. On the TV: Moonlight**

| TV | How to install Moonlight |
|---|---|
| **Fire TV** | From the [Amazon Appstore](https://www.amazon.com/gp/product/B00JK4MFN2): search for *Moonlight Game Streaming*. |
| **Android TV / Google TV** | From [Google Play](https://play.google.com/store/apps/details?id=com.limelight): search for *Moonlight Game Streaming*. |
| **Samsung** (2020 or newer, Tizen 5.5+) | Download `Moonlight.wgt` from [Moonlight Tizen](https://github.com/brightcraft/moonlight-tizen/releases/latest) and install it with Apps2Samsung, the same way as IvanaFin ([Install on Samsung](#install-on-samsung)). |
| **LG** | Download the file ending in `_arm.ipk` from [Moonlight TV](https://github.com/mariotaku/moonlight-tv/releases/latest) and install it with webOS Dev Manager, the same way as IvanaFin ([Install on LG](#install-on-lg)). |

Use these versions: the Games tile looks for exactly these apps.

**3. Connect the two**

1. Have the PC and the TV on the same home network, and open Moonlight on the TV (or press the Games tile).
2. Choose your PC. Moonlight shows a PIN: on the PC, enter it in Sunshine's page under **PIN**.
3. Connect a game controller to the TV, and pick a game.

From then on, the Games tile takes you to Moonlight. If it says *Games needs the Moonlight app on this TV*, Moonlight isn't
installed there yet. A network cable to the PC (and the TV, if you can) makes the picture much steadier than Wi-Fi.

## Discover: find it, request it, watch it

<p align="center"><img src="images/discover.jpg" width="860" alt="IvanaFin's Discover screen: Dune: Part Three across the top with its ratings and story, and a row of trending posters below"><br><sub>Discover - what's trending, with ratings, right on the TV</sub></p>

**Not in your library yet? Ask for it from the sofa.** Discover shows what's trending, popular and coming up, with ratings,
cast and similar titles. Found something? Press **Request**, and your server fetches it and adds it to Jellyfin - no phone
or computer needed.

<table>
  <tr>
    <td align="center"><img src="images/discover-request.jpg" width="430" alt="The page for Severance, with a Request button"><br><b>1. Open a film or show</b> and press <b>Request</b></td>
    <td align="center"><img src="images/discover-seasons.jpg" width="430" alt="The request box for Severance, with seasons 1 and 2 ticked"><br><b>2. Choose the seasons</b> you want</td>
  </tr>
  <tr>
    <td align="center"><img src="images/discover-requested.jpg" width="430" alt="The page for Severance after requesting: the button says Pending"><br><b>3. Requested:</b> your server starts looking for it</td>
    <td align="center"><img src="images/discover-downloading.jpg" width="430" alt="The page for Severance showing Downloading 45%, 12 min left"><br><b>4. See how far it is,</b> then watch it in your library</td>
  </tr>
</table>

- **Search** all films and shows, or browse the **Movies** and **TV Shows** tabs.
- **Request** tab: everything that was asked for, and whether it's available yet.
- Already have it? The button says **Go to** and opens it in your library.
- Choose the **quality** too, if your Seerr account is allowed to.

### Discover needs Seerr

Everything else works with a plain Jellyfin server, but **Discover only works if your server has
[Seerr](https://github.com/seerr-team/seerr) set up**. Without it, the Discover button is still there, but its rows
say *Couldn't load this row*.

**Never done this before?** The [PC guide](https://chad2bad.github.io/IvanaFin-TV/guide/server.html) shows every click with pictures.

**On a Windows PC, the quick way:** with Jellyfin and [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/)
installed and running, paste this into PowerShell. [`server-setup/setup.ps1`](server-setup/setup.ps1) installs and connects
everything below plus qBittorrent and [IvanaFin for the browser](#jellyfin-web) (add `-NoWeb` to leave that out), and writes all
addresses, logins and API keys to *IvanaFin logins.txt* on your desktop. Afterwards you only add your indexers in Prowlarr and a
subtitle account in Bazarr. It's meant for a new setup: if you already run these programs, use the steps below instead.

```
irm https://raw.githubusercontent.com/CHAD2BAD/IvanaFin-TV/main/server-setup/setup.ps1 -OutFile $env:TEMP\ivf-setup.ps1; powershell -ExecutionPolicy Bypass -File $env:TEMP\ivf-setup.ps1
```

**By hand:**

1. Set up the download side first. All of these are needed - Discover depends on them working together:
   - [Radarr](https://github.com/Radarr/Radarr) (films) and [Sonarr](https://github.com/Sonarr/Sonarr) (shows),
     with a download client (for example qBittorrent).
   - [Prowlarr](https://github.com/Prowlarr/Prowlarr), connected to Radarr and Sonarr: it gives them the
     indexers to search. Without it, requests are accepted but nothing is ever found.
   - [Cleanuparr](https://github.com/Cleanuparr/Cleanuparr), connected to Radarr and Sonarr: it removes
     stuck or stalled downloads and searches again. Without it, a request can sit at "Downloading" forever.

   Also recommended:
   - [FlareSolverr](https://github.com/FlareSolverr/FlareSolverr), added to Prowlarr: lets Prowlarr use
     indexers that sit behind Cloudflare's "checking your browser" page. Without it, those indexers fail.
   - [Recyclarr](https://github.com/recyclarr/recyclarr): keeps Radarr's and Sonarr's quality profiles in
     line with the [TRaSH Guides](https://trash-guides.info), so requests download in a sensible quality and size.
   - [Bazarr](https://github.com/morpheus65535/bazarr), connected to Radarr and Sonarr: downloads subtitles
     for what they bring in.
2. Install and set up [Seerr](https://github.com/seerr-team/seerr), connected to your Jellyfin server and to
   Radarr / Sonarr. In Seerr's settings:
   - **Users:** import your Jellyfin users (*Users > Import Jellyfin Users*). Every person who should
     request needs a Seerr user with the **Request** permission - without it Discover still opens, but
     requests are refused. Give **Auto-Approve** too if requests should download straight away instead of
     waiting for you to approve them.
   - **Services:** pick the default Radarr and Sonarr server, with a root folder and quality profile that
     really exist there (a wrong root folder makes every request fail).
3. Install the [Jellyfin Enhanced](https://github.com/n00bcodr/Jellyfin-Enhanced) plugin on your
   Jellyfin server and enter your Seerr address and API key in its settings (the TV apps and web use it).
4. **Cancel button (recommended):** run the small [IvanaFin Seerr helper](seerr-helper) with Docker
   on the same machine as Jellyfin. It gives Discover a real **Cancel**: the request is removed in Seerr
   *and* the download is stopped in Radarr / Sonarr. Without it, the Cancel button isn't shown. (On Jellyfin
   web it only works when Jellyfin is opened over `http`, on your home network.)
5. Restart IvanaFin on the TV, or reload Jellyfin web.

## Jellyfin web

IvanaFin for Jellyfin in a **browser**, on your own server. It is built on Jellyfin's own web client, so it looks like the TV app but is a separate, older design. It is added once, through the
[JavaScript Injector](https://github.com/n00bcodr/Jellyfin-JavaScript-Injector) plugin; your server then loads
IvanaFin from this repository, so it stays up to date by itself. It changes Jellyfin web for **everyone** who
uses your server in a browser, and brings the ElegantFin theme with IvanaFin's colours - if you already use a
theme in *Dashboard > General > Custom CSS*, remove it. Tested with Jellyfin 12.4.

> **Important:** IvanaFin web needs the **Desktop (Legacy)** display mode. After installing, each person opens
> Jellyfin in their browser, goes to **Settings > Display**, sets **Display mode** to **Desktop (Legacy)**, saves and
> reloads the page. This is remembered per browser, so do it once on every computer / browser.

**With the installer** (Windows, macOS, Linux)

1. In Jellyfin: **Dashboard > API Keys > +**, name it "IvanaFin", and copy the key.
2. Download [web/install.ps1](web/install.ps1) (*Download raw file* button) and run it with your server's address:

   ```
   powershell -ExecutionPolicy Bypass -File install.ps1 -Server http://<your-server>:8096
   ```

   On macOS / Linux use [PowerShell](https://learn.microsoft.com/powershell/scripting/install/installing-powershell):
   `pwsh -File install.ps1 -Server http://<your-server>:8096`

   It asks for the API key. If the JavaScript Injector plugin isn't there yet, it installs it and asks
   to restart Jellyfin once (in Docker, start the container again if it stops instead of restarting).
   Add `-Check` to only see what is installed. To run it without questions, put the key in the environment variable
   `JELLYFIN_API_KEY` and add `-Restart`.
3. Open Jellyfin in your browser, set **Settings > Display > Display mode** to **Desktop (Legacy)**, and reload the
   page (**Ctrl+F5**).

**By hand**

1. **Dashboard > Plugins > Repositories** (or *Catalog* > the settings icon): add a repository named
   `n00bcodr Plugins` with the URL
   `https://raw.githubusercontent.com/n00bcodr/jellyfin-plugins/main/manifest.json`
2. **Dashboard > Plugins > Catalog**: install **JavaScript Injector**, then restart Jellyfin.
3. **Dashboard > Plugins > JavaScript Injector**: add a script named `IvanaFin`, paste this, make sure it is
   enabled, and save:

   ```js
   // IvanaFin for Jellyfin web - https://github.com/CHAD2BAD/IvanaFin-TV#jellyfin-web
   (function () {
     if (window.IvfWebLoader) return; window.IvfWebLoader = true;
     var s = document.createElement('script');
     s.src = 'https://cdn.jsdelivr.net/gh/CHAD2BAD/IvanaFin-TV@main/web/ivanafin.js';
     s.onerror = function () { console.error('IvanaFin could not be loaded from ' + s.src); };
     (document.head || document.documentElement).appendChild(s);
   })();
   ```
4. In Jellyfin, set **Settings > Display > Display mode** to **Desktop (Legacy)**, then reload the page (**Ctrl+F5**).

The home screen picks its tiles the same way as the TV app. Games can only be played on the TV, so in a browser that tile
just says so. To choose your own tiles, go to **Settings > Home** in Jellyfin: the library order and the *Display in My
Media* ticks.

Updates arrive by themselves within about 12 hours of a new version here (that's how long the
[jsDelivr](https://www.jsdelivr.com) copy is kept).

> **Installed before this repository was renamed** (it used to be IvanaFin-Samsung)? Your server still loads
> from the old address, which keeps working. To switch to the new one, run the installer again - it updates
> the `IvanaFin` script in place.

**To remove it:** run the installer again with `-Uninstall` at the end, or delete the `IvanaFin` script under
**Dashboard > Plugins > JavaScript Injector**, then reload the page.

## Build it yourself

The Android app needs JDK 21, the Android SDK, and a GitHub token for its FFmpeg decoder: see
[wholphin-extensions](https://github.com/damontecres/wholphin-extensions#pre-built-binaries) for the two lines to put in
`~/.gradle/gradle.properties`. An app you build yourself is signed with your own key, so it can't be installed over a
released one.

Windows PowerShell. The LG app also needs [Node.js](https://nodejs.org) and LG's CLI
(`npm install -g @webos-tools/cli`).

```
powershell -ExecutionPolicy Bypass -File build.ps1 -Unsigned     # Samsung: IvanaFin.wgt (unsigned)
powershell -ExecutionPolicy Bypass -File build.ps1 -Only lg      # LG: IvanaFin.ipk
powershell -ExecutionPolicy Bypass -File build.ps1 -Only android -Public   # Android: IvanaFin.apk
powershell -ExecutionPolicy Bypass -File web\build.ps1           # Jellyfin web: web\ivanafin.js
```

With an [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) certificate and Tizen's `sdb`,
`build.ps1 -Tv <TV address>` also signs the Samsung app and installs it on the TV (`tools\sign-install.ps1`).
To try the LG app without a TV, LG's free
[webOS TV Simulator](https://webostv.developer.lge.com/develop/tools/simulator-installation) opens the
unpacked app in `build\lg`.

Layout: `src\` is the TV app, the same for Samsung and LG (`src\js` has one file per screen, joined into
`app.js` by build.ps1; the differences between the two TVs are in `src\js\platform.js`). `samsung\` and `lg\`
hold each TV's app details and icons. The Jellyfin web version is `web\` with the scripts in `scripts\`;
`seerr-helper\` is the optional Cancel helper for Discover.

## Credits and licences

- The TV apps are IvanaFin's own code. They use [Roboto](https://fonts.google.com/specimen/Roboto) and
  [Material Icons](https://fonts.google.com/icons) by Google (Apache License 2.0), included in the app.
- The Android app plays video with [AndroidX Media3 / ExoPlayer](https://github.com/androidx/media) (Apache License 2.0)
  and [FFmpeg](https://ffmpeg.org), through the ready-made decoder from
  [wholphin-extensions](https://github.com/damontecres/wholphin-extensions) by damontecres (GPL-2.0).
- The **Jellyfin web** version runs inside Jellyfin's web client (GPL-2.0) and loads the **ElegantFin** theme
  by lscambo13 from its CDN - see its own licence.
- The Jellyfin web version's artist pages use [Deezer](https://www.deezer.com)'s public API (the artist's name is
  sent to it when the page opens); IvanaFin is not affiliated with Deezer.
- **JavaScript Injector** and **Jellyfin Enhanced** plugins by n00bcodr.
- **Moonlight** and **Sunshine** are separate projects by their own authors; IvanaFin only opens Moonlight. The Games tile's
  pictures are loaded from Steam and belong to the games' owners.
- **Star Wars facts** shown in the Planets / Characters / Starships rows are summarised from
  [Wookieepedia](https://starwars.fandom.com) (text under CC BY-SA 3.0). The pictures are copies from
  Wookieepedia kept in [extras/star-wars](extras/star-wars);
  they belong to their owners. Star Wars is a trademark of Lucasfilm Ltd. This project is not affiliated
  with Lucasfilm or Disney.
- Samsung and Tizen are trademarks of Samsung Electronics; LG and webOS are trademarks of LG Electronics.
  This project is not affiliated with Samsung or LG.

This repository is under the **Mozilla Public License 2.0** (see [LICENSE](LICENSE)).
