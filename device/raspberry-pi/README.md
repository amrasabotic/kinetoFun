# Raspberry Pi TV kit

Turns a Raspberry Pi into a KinetoFun TV: it boots straight into Chromium full screen on the TV
pairing page, with the webcam allowed for the site so no permission prompt ever appears.

## Hardware

- Raspberry Pi 5, 8 GB, with the official 27 W power supply and the active cooler
- NVMe drive or an A2 microSD card, 32 GB or larger. The data partition takes 4 GiB and the
  system must keep at least 1 GiB free after it; on a 16 GB card that is not the case, and the
  unit stays without protection. The NVMe case is handled by the code (the partition names are
  derived from the disk name) but untested; the SD card case is tested on disk images so far.
- Micro-HDMI to HDMI cable
- 720p or 1080p wide-angle webcam with good low-light performance, mounted on the TV

## Install

A unit is installed from a laptop over SSH. The laptop builds a kit bundle from one commit of
this repository, copies it into the unit's memory (`/dev/shm`), runs `setup.sh` from there and
removes it. The unit never holds the repository, its history or any login, and never needs
access to GitHub. Never clone the repository onto a unit.

1. Flash Raspberry Pi OS Trixie 64-bit (desktop) with Raspberry Pi Imager. Set the user that
   should run the kiosk, a host name and SSH. While preparing a unit, connect a network cable and
   leave Wi-Fi empty in Imager: the workshop's Wi-Fi password then never lands on the card.
   Customers never need a cable; they connect Wi-Fi from a phone (see Wi-Fi setup).
2. From the repository root on the laptop (Git Bash on Windows):

       bash device/install-unit.sh kineto@kinetofun-pi.local KF-TV-001 --wifi-country=AL

   It prints the kit's commit and checksum, then the output of `setup.sh`, which ends with
   `Done.`. `sudo` on the unit asks for the user's password; without an SSH key, the SSH
   password is asked twice before that (copy, then run). Options for `ssh` and `scp`, such as a
   key, go in `KF_SSH_OPTS`, for example `KF_SSH_OPTS="-i $HOME/.ssh/kinetofun"` (no spaces
   inside a path).
3. Restart the unit: `ssh -t kineto@kinetofun-pi.local sudo reboot`.

The kit is `device/raspberry-pi` at the current commit. The script refuses while that folder has
uncommitted changes; `KIT_REF=<commit>` installs another commit, and `KIT_REF=$(git stash create)`
tries uncommitted changes to tracked files. The unit records the commit in
`/etc/kinetofun/kit-rev`.

`KF-TV-001` is this unit's device key. Use a different key for every unit: the server ties
pairing and the signed-in account to the key. Keys are 3 to 64 letters, digits, `-` or `_`.
An argument after the key overrides the site, for example `https://staging.example.com` (an
origin only: no path, no quotes).

`--wifi-country` is the two-letter code of the country the unit ships to. The Wi-Fi radio stays
blocked until it is set. Kosovo (`XK`) is not in the regulatory database, so use `AL` there.
It can be left out when the Pi already has a country set.

Without a network between the laptop and the unit, use a kit file on a USB stick.
`bash device/install-unit.sh --build-only` writes `dist/pi-kit/kinetofun-kit-<commit>.tar` and its
`.sha256`. Copy both to the stick, then on the unit, in the stick's folder:

    sha256sum -c kinetofun-kit-<commit>.tar.sha256
    mkdir /dev/shm/kit && tar -xf kinetofun-kit-<commit>.tar -C /dev/shm/kit --strip-components=2
    sudo bash /dev/shm/kit/setup.sh KF-TV-001 --wifi-country=AL
    rm -rf /dev/shm/kit

The first restart after `setup.sh` takes a few minutes longer than usual: the data partition is
made (see Power-cut protection). The boot logo stays on screen. Do not unplug the unit. Once the
TV shows the Wi-Fi setup screen or the TV page, switch protection on, restart, and check it:

    sudo kinetofun-protect on
    sudo reboot
    kinetofun-protect status

`status` exits 0 only when protection is really in effect. If `on` reports that there is no
data area, the reason is in `/run/kinetofun-data.state` and `/run/kinetofun-datapart.log` (for
example a card that is too small).

If Wi-Fi was used while preparing the unit, delete those networks before shipping, so the
customer's unit goes to Wi-Fi setup after 20 seconds instead of retrying them for two minutes.
Do this before `kinetofun-protect on`: a protected unit cannot be changed by hand, and `on` lists
the saved networks that will ship with the unit.

    nmcli -t -f NAME,TYPE connection show | awk -F: '$2=="802-11-wireless"{print $1}' | xargs -r -d '\n' -n1 sudo nmcli connection delete

## Wi-Fi setup

A unit with no network at boot starts its own hotspot, and the customer connects it to their
Wi-Fi from a phone:

1. The TV shows a QR code, the hotspot name (`KinetoFun Setup` plus the last four characters of
   the Wi-Fi MAC address, for example `KinetoFun Setup AD15`) and a password. The password is
   random and changes on each boot.
2. The phone camera reads the code and joins the hotspot. The setup page opens by itself
   (captive portal) or at `http://192.168.4.1`.
3. The customer picks their network and types its password. The phone loses the hotspot while
   the unit tries the network, so the TV shows the progress and the result.
4. Success means the site answers over Wi-Fi, not just that the network was joined. Wrong
   password, network not found, no address from the router and joined-but-no-internet each get
   their own message, and the hotspot comes back with the same password for another try.

How an attempt works, and why:

- NetworkManager's automatic reconnect is held off on the Wi-Fi device for the length of the
  attempt. Otherwise it rejoins a saved network the moment the hotspot stops and races the attempt.
- Each attempt uses a fresh profile (`kinetofun-try`). `nmcli device wifi connect` refuses any
  password for a network that already has a saved profile, so a changed router password could
  never be entered. The saved profile stays untouched when the attempt fails, and is replaced by
  the new one when it succeeds.
- An iPhone usually needs 10 to 12 seconds from "Join" until the setup page shows. The unit
  answers within a fraction of a second; the rest is the phone joining and checking for a
  sign-in page.

When it starts setup:

- No saved Wi-Fi network and no cable: after 20 seconds.
- Saved networks that don't reach the site: after two minutes. While waiting for setup, saved
  networks are tried again every three minutes, but never while a phone is on the hotspot.
- A connected network cable always skips setup.

Not supported yet: networks that need a username (WPA2-Enterprise), hotel-style sign-in pages,
and Wi-Fi dropping while the unit is in use (unplug and replug to get back to the boot check).

The service is `kinetofun-provision` (`journalctl -u kinetofun-provision` shows what it did,
including nmcli's own error line for a failed attempt; it never logs passwords). To try setup on a
unit that is online, plug in a cable so SSH keeps working, then:

    sudo systemctl stop kinetofun-provision
    sudo python3 /usr/local/lib/kinetofun-provision/service.py --force-setup

`--force-setup` skips the boot check, ignores the cable and checks the site through Wi-Fi only.

### On a laptop

The service has a fake mode that replaces `nmcli` with a scripted list of networks:

    python3 device/raspberry-pi/provision/service.py --fake

Open the phone page at `http://127.0.0.1:8080/` and the TV screen at
`http://127.0.0.1:8080/tv/loading.html?to=https://kineto.fun/tvsetup`. The password picks the
outcome: one starting with `wrong`, `noaddress`, `failed` or `nointernet` (for example
`wrongpass`) fails that way, and any other password of 8 or more characters connects. Type the
network name `Missing` under "Network not listed?" to get "network not found". Tests:
`python3 -m unittest discover -s device/raspberry-pi/provision`.

## The kiosk browser

The launcher (`kinetofun-kiosk.sh`) starts Chromium with:

- `WebRtcPipeWireCamera` disabled. Through PipeWire, Chromium asks the desktop portal for the
  camera, and the portal shows its own "Allow app to use the camera" dialog, which the managed
  policy cannot answer. Without it Chromium opens the USB camera directly.
- `NonMilestoneUpdateToast` disabled: no "Chrome was updated" bubble after an OS update of
  Chromium.
- A 1920×1080 window from the start, so the loader does not render small and then jump.

The desktop uses a fully transparent cursor theme (`kinetofun-blank`), because the compositor
draws the arrow in the middle of the screen even with no mouse attached. A mouse plugged in at the
workshop is invisible too; use SSH for maintenance.

The loader's logo covers exactly the logo of the desktop background, so the hand-over from the
background to the browser shows no jump. Regenerate `background.png` and keep the loader's logo
width in step when the logo changes.

One press of the case button shuts the unit down cleanly; the next press starts it again. The
desktop's default for that button opens a window with Shutdown, Reboot and Logout, which a unit
without a mouse cannot close. Holding the button for several seconds still cuts the power at once.

Known: between the boot logo and the desktop the TV goes black for a moment while the desktop
takes over the display. Its length depends on the TV (about 2 to 3 seconds on an older 1080p set).

## Power-cut protection

What has been tested on a unit is listed under "Verified on hardware".

A power cut while the card is being written can damage its file system. Protection removes the
writes. The card has three areas:

| Area | Mounted | Holds |
| --- | --- | --- |
| Start-up (`/boot/firmware`) | read-only | Firmware, kernel and `cmdline.txt` |
| System (`/`) | read-only, with an overlay in memory that takes every change | The operating system and this kit |
| Data (the last partition, 4 GiB) | read-write | Saved Wi-Fi networks, the browser profile (pairing and sign-in) and the browser cache |

Nothing is written to the start-up and system partitions, which is what keeps a power cut from
damaging them. The data area is checked at every start, repaired when it can be, and rebuilt empty
when it cannot. It is mounted with `data=journal`, so a file's new size and new contents reach
the card together: with the default mode a cut could leave zeros at the end of the browser's
storage log, and the browser then silently ignored every later save, so the TV forgot its pairing
at each start. The intended worst case after a power cut is that the unit asks for Wi-Fi and
pairing again; a data area that cannot be mounted does not stop the start. Everything else that
changes while the unit runs is kept in memory and is gone at the next start: the journal
(`Storage=volatile`, at most 32 MB), files in the home folder, and swap, which is compressed
memory only (no swap file).

The read-only system is the Debian `overlayroot` package, switched on through `raspi-config`. The
card is only protected when the overlay really runs: if its start-up script fails, the unit
starts as a normal writable system and says nothing. Always check with `status`.

    sudo kinetofun-protect on       # checks the data area and swap, lists the saved Wi-Fi networks,
                                    # makes /boot/firmware read-only, switches the overlay on,
                                    # skips the start-up check of the system partition
    sudo kinetofun-protect off      # runs that check again, switches the overlay off
    kinetofun-protect status        # reports what is really in effect

Both `on` and `off` take effect at the next restart. `off` loses what was changed since the last
start, because that lives in memory. After `off` the boot partition stays read-only until
`sudo mount -o remount,rw /boot/firmware`.

Before the system is mounted, the start-up image checks it with `fsck`, and that check rewrites
the superblock at every start even when the file system is clean. A protected system partition is
never mounted writable, so it has nothing to repair: `on` adds `fsck.mode=skip` to `cmdline.txt`
and `off` removes it. The data area keeps its own check at every start.

`status` exits 0 only when all of these hold: `/` is an overlay; the system partition is mounted
read-only; `/boot/firmware` is read-only; the data area is mounted read-write with its three
folders (`nm`, `chromium`, `chromium-cache`) bound onto the Wi-Fi profiles folder and the browser
profile and cache; swap is compressed memory only; the start-up check was skipped (and is never
skipped on a writable system); and no sector has been written to the system or start-up
partition since the start. It names the case "switched on but not active" when the
settings say on but the overlay did not start.

A protected unit cannot be changed by hand: run `kinetofun-protect off` and restart first. Removing
`overlayroot=tmpfs` and `fsck.mode=skip` from `cmdline.txt` on any computer (the start-up partition
shows as a normal drive) switches protection off too. Remove both: without the overlay the system
is writable and needs its start-up check. `setup.sh` removes a leftover `fsck.mode=skip`.

How the data area comes to be:

1. `setup.sh` adds `kinetofun.datapart=4096` to `cmdline.txt`, only when the unit has no data area
   and no third partition.
2. At the next start, before the system is mounted, the kernel step shrinks the system partition
   and creates partition 3 in the last 4096 MiB of the card. It makes no file system. If any
   safety condition fails, it changes nothing and the unit starts as before.
3. `kinetofun-data.service` finds that partition, creates the file system (label `kfdata`) only
   when the partition has no signature at all, copies the saved Wi-Fi networks and the browser
   profile into it, writes the marker `/etc/kinetofun/datapart` (the partition's PARTUUID) and
   removes the arming word. The copies on the system partition are deleted; the browser cache is
   not copied and refills from the network.
4. At every later start the service checks and mounts the area from the marker, and binds the
   three folders. `cat /run/kinetofun-data.state` shows `ok`, `absent`, `rebuilt` or `failed`;
   `journalctl -u kinetofun-data` shows why. When step 2 refused, `/run/kinetofun-datapart.log`
   gives its reason, and the service repeats it in the journal.

A partition with any other signature is never formatted: the state is `failed` and the unit runs
without a data area.

## What it installs

| File | Purpose |
| --- | --- |
| `/etc/chromium/policies/managed/kinetofun.json` | Camera and autoplay allowed for the site; no sign-in, translate or notification prompts |
| `/etc/kinetofun.env` | The page the kiosk opens, the site origin, the device key and the kiosk user, each in single quotes |
| `/etc/kinetofun/kit-rev` | The commit the installed kit was built from (only for a kit built by `install-unit.sh`) |
| `/usr/lib/kinetofun/datapart.sh` | Partition logic used by the early start-up step that makes the data partition |
| `/etc/initramfs-tools/hooks/kinetofun-datapart`, `/etc/initramfs-tools/scripts/local-premount/kinetofun-datapart` | Put the partition tools and logic into the initramfs and run the step once, before the system is mounted |
| `/usr/local/sbin/kinetofun-data`, `kinetofun-data.service` | Check, repair or rebuild and mount the data area at every start; bind its folders |
| `/usr/local/bin/kinetofun-protect` | `on`, `off` and `status` for the read-only system (`on` and `off` need sudo) |
| `/etc/kinetofun/datapart` | Marker: the PARTUUID of the data partition |
| `/etc/systemd/journald.conf.d/kinetofun.conf` | Journal in memory only, 32 MB at most |
| `/etc/rpi/swap.conf.d/kinetofun.conf` | Swap as compressed memory only, no swap file |
| `/usr/share/kinetofun/loading.html` | Offline-safe logo and spinner shown at boot; opens the TV page once the site answers, and shows the Wi-Fi setup screen when the setup service is running it |
| `/usr/local/lib/kinetofun-provision/` | Wi-Fi setup service: hotspot, phone setup page, status for the TV screen |
| `kinetofun-provision.service` | Runs the Wi-Fi setup service as root at boot, restarted if it stops |
| `/etc/NetworkManager/dnsmasq-shared.d/kinetofun-portal.conf` | While the hotspot runs, every name resolves to the unit so phones open the setup page |
| `kinetofun-timesync.service` | Sets the clock at boot (the Pi has no battery clock); uses the site's time when a network blocks NTP |
| `/etc/systemd/timesyncd.conf.d/kinetofun.conf` | Extra NTP servers |
| `/usr/local/bin/kinetofun-kiosk` | Launcher that restarts Chromium if it exits or crashes |
| `~/.config/labwc/autostart` | Starts the launcher with the desktop session |
| `~/.config/labwc/environment` | Selects the transparent cursor theme |
| `~/.config/labwc/rc.xml` | Case button: one press shuts the unit down |
| `/usr/share/icons/kinetofun-blank` | The transparent cursor theme |
| `~/.config/kanshi/config` | Desktop forced to 1920×1080 at 60 Hz to match the boot screen |
| `/etc/xdg/labwc/autostart` | Logo background started first; desktop icons and taskbar lines commented out (uncomment them to get the normal desktop back) |
| `getty@tty1.service` | Masked, so no text console login blanks the screen during boot; use SSH, or `sudo systemctl unmask getty@tty1` to restore it |
| `/usr/share/kinetofun-background.png` | White screen with the logo, shown until Chromium opens; regenerate `background.png` when the logo changes |
| `/boot/firmware/cmdline.txt` | Both HDMI ports forced to 1920×1080 at 60 Hz, so every TV (4K included) behaves the same; boot text hidden; `kinetofun.datapart=4096` until the data partition exists; `overlayroot=tmpfs` and `fsck.mode=skip` while protection is on |
| `/etc/fstab` | `ro` on the `/boot/firmware` line while protection is on (set by `kinetofun-protect on`) |
| `/boot/firmware/config.txt` | Rainbow boot screen turned off |
| `/usr/share/plymouth/themes/kinetofun` | Boot splash showing the KinetoFun logo; copy `public/logo.png` to `plymouth/logo.png` when the logo changes |

## Checking a unit

1. Open `chrome://gpu` and confirm WebGL reports hardware acceleration. Software rendering is too slow for the games.
2. Open the TV page with `?handdebug=1` appended to read hand-tracking frame rate. The panel
   stays on, also across page changes, until the browser restarts; `?handdebug=0` turns it off.
3. Confirm the webcam is seen: `v4l2-ctl --list-devices`.
4. `journalctl -t kinetofun-kiosk` is empty on a healthy unit; a line there means the address in
   `/etc/kinetofun.env` was unusable and the kiosk fell back to another one.
5. `kinetofun-protect status` exits 0 on a unit that is ready to ship, and
   `cat /run/kinetofun-data.state` prints `ok`.
6. `cat /etc/kinetofun/kit-rev` names the commit of the installed kit.
7. The Wi-Fi radio is on, which the customer's Wi-Fi setup needs: `/usr/sbin/rfkill list wifi`
   shows `Soft blocked: no` and `Hard blocked: no`, `nmcli radio wifi` prints `enabled`, and
   `/usr/sbin/iw reg get` shows the country given at install.

## Changing the device key or site

Edit `/etc/kinetofun.env` and the policy file, then reboot. Keep every value in single quotes, for
example `KF_URL='https://kineto.fun/tvsetup?device=KF-TV-001&handdebug=1'`; without them an `&`
cuts the address. If `KF_URL` is missing or unusable, the kiosk opens the site from `KF_ORIGIN`
with `KF_DEVICE_KEY`, or `https://kineto.fun/tvsetup` when those are missing too. Installing the
kit again with the new key or site also works. On a protected unit, switch protection off first
(see Updates).

## Updates

The kiosk always loads the live site, so site updates need no action on the Pi. A protected unit
never updates its system or browser by itself. Update it like this:

    sudo kinetofun-protect off
    sudo reboot
    sudo mount -o remount,rw /boot/firmware
    sudo apt update && sudo apt full-upgrade
    sudo kinetofun-protect on
    sudo reboot

`setup.sh` refuses to run while protection is active and asks for the same `off` and restart. On a
unit that was never protected, `sudo apt update && sudo apt full-upgrade` and a reboot are enough.

A kit update is the install command from the laptop, between the same `off` and `on`. Give the
unit's own device key, and its site again if it uses one other than `https://kineto.fun` (setup
writes the default otherwise). `--wifi-country` can be left out because the unit has one already:

    # on the unit
    sudo kinetofun-protect off
    sudo reboot
    # on the laptop
    bash device/install-unit.sh kineto@kinetofun-pi.local KF-TV-001
    # on the unit
    sudo kinetofun-protect on
    sudo reboot

## Verified on hardware

On a Raspberry Pi 5 with Raspberry Pi OS Trixie 64-bit, Chromium 156, labwc 0.20 and
NetworkManager 1.52:

- Boot into the loader and the TV page; the loader served by the setup service.
- No camera dialog with no stored portal permission; hand control works.
- No update bubble after a simulated Chromium update.
- No pointer on screen, with or without a mouse.
- A quoted address with two query parameters opens intact; an unquoted `&` falls back to the
  unit's own address and logs it.
- Wi-Fi setup from an iPhone: the QR code joins the hotspot and the setup page opens by itself.
  Wrong password on a saved and on a new network, a correct password on a network that already
  has a saved profile, and a connect through to the TV page.
- The password field on the setup page draws no "Use Strong Password" offer from iOS.
- A unit with no saved network and no cable goes to setup by itself and is set up from a phone.
- A unit whose saved network is out of reach goes to setup about two minutes after boot.
- `setup.sh` on a unit without a data area: the next start made the 4 GiB data partition and
  kept the saved Wi-Fi network and the pairing. After `kinetofun-protect on` and a restart,
  `status` exits 0 and a file left in the home folder is gone at the next start.
- Seven real power cuts (on the welcome page, during the start, during a game, just after a
  disconnect, just after a pairing): the unit started every time, `status` exited 0 and the
  system and start-up partitions were unchanged. Under the default data mode two of them lost a
  pairing made shortly before, which is why the data area now uses `data=journal`.
- Records appended to a file on the data area without a sync, then an instant reset: under the
  default data mode the file came back with zeros in place of its last records in 3 of 3 resets;
  with `data=journal`, in none of 4, and `status` exited 0 each time.
- With `data=journal`, a pairing made from a phone survived an instant reset about three minutes
  later: the TV came back paired.
- One press of the case button powers the unit off with no window; the next press starts it.
- An install with `install-unit.sh` over SSH, on a unit set back to the radio state of a fresh
  card (radio blocked, no Wi-Fi country, setup service off): the installed files matched the
  commit, `kit-rev` named it, and nothing of the kit or the repository stayed on the card. The
  radio was on with the given country after setup, after a restart and with protection on; it
  came up from its saved state, before the setup service switches it on.

Not verified yet: an Android phone joining the hotspot from the QR code and opening the setup
page; an install on a freshly flashed card (check the radio with "Checking a unit" and the
hotspot name in a phone's join list on the first new card); a pairing kept through a pulled
plug, rather than a reset, with `data=journal`.
