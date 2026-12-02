#!/bin/sh
# Switches the read-only system (overlay file system plus a write-protected boot partition) on
# or off, and reports what is really in effect.
#
# Usage: kinetofun-protect on | off | status
#
# status looks at the running system, never at the settings alone: if the overlay script fails
# at start-up, the unit runs normally and says nothing.
#
# The environment variables below move the inputs of status. They exist for the tests only.
set -u

MOUNTINFO="${KF_MOUNTINFO:-/proc/self/mountinfo}"
CMDLINE="${KF_CMDLINE:-/boot/firmware/cmdline.txt}"
PROC_CMDLINE="${KF_PROC_CMDLINE:-/proc/cmdline}"
FSTAB="${KF_FSTAB:-/etc/fstab}"
SWAPS="${KF_SWAPS:-/proc/swaps}"
SWAP_FILE="${KF_SWAP_FILE:-/var/swap}"
SYS_DEV="${KF_SYS_DEV:-/sys/dev/block}"
BOOT_DIR="${KF_BOOT_DIR:-/boot/firmware}"
ENV_FILE="${KF_ENV_FILE:-/etc/kinetofun.env}"
MARKER="${KF_MARKER:-/etc/kinetofun/datapart}"
DATA_MOUNT="${KF_DATA_MOUNT:-/var/lib/kinetofun}"
NM_DIR="${KF_NM_DIR:-/etc/NetworkManager/system-connections}"
ROOT_RO=/media/root-ro
OVERLAY_WORD=overlayroot=tmpfs
# The initramfs checks the system partition with fsck -y before mounting it, and e2fsck rewrites
# the superblock even when the file system is clean. While the partition is only ever mounted
# read-only there is nothing to repair, so the check is skipped; a writable system keeps it.
SKIP_WORD=fsck.mode=skip
SKIP_RE='fsck\.mode=skip'
ARM_WORD=kinetofun.datapart

FAILED=0
DATA_SOURCE=""

die() {
  echo "kinetofun-protect: $*" >&2
  exit 1
}

# One line per check. A failed check is counted, never fatal by itself.
report() {
  if [ "$1" = ok ]; then
    printf '  ok    %s\n' "$2"
  else
    printf '  FAIL  %s\n' "$2"
    FAILED=$((FAILED + 1))
  fi
}

# Prints root|options|fstype|source|superblock options|major:minor of the topmost mount at a path.
mount_entry() {
  awk -v mp="$1" '
    $5 == mp {
      for (i = 7; i <= NF && $i != "-"; i++) ;
      found = 1
      entry = $4 "|" $6 "|" $(i + 1) "|" $(i + 2) "|" $(i + 3) "|" $3
    }
    END { if (found) print entry }
  ' "$MOUNTINFO"
}

field() {
  printf '%s\n' "$2" | cut -d'|' -f"$1"
}

# has_opt NAME LIST...: NAME is one item of a comma separated list.
has_opt() {
  want=$1
  shift
  for list in "$@"; do
    case ",$list," in
      *,"$want",*) return 0 ;;
    esac
  done
  return 1
}

# has_word WORD FILE: WORD is one whole item of the kernel command line in FILE.
has_word() {
  case " $(cat "$2" 2> /dev/null) " in
    *" $1 "*) return 0 ;;
  esac
  return 1
}

kiosk_home() {
  if [ -n "${KF_KIOSK_HOME:-}" ]; then
    echo "$KF_KIOSK_HOME"
    return
  fi
  # shellcheck disable=SC1090
  user=$(. "$ENV_FILE" 2> /dev/null && echo "${KF_KIOSK_USER:-}")
  [ -n "$user" ] && getent passwd "$user" | cut -d: -f6
}

check_overlay() {
  e=$(mount_entry /)
  if [ "$(field 3 "$e")" = overlay ]; then
    report ok "the system is an overlay (changes stay in memory)"
  else
    report fail "the system is not an overlay"
  fi
}

check_root_ro() {
  e=$(mount_entry "$ROOT_RO")
  if [ -n "$e" ] && has_opt ro "$(field 2 "$e")" "$(field 5 "$e")"; then
    report ok "the system partition is mounted read-only"
  else
    report fail "the system partition is not mounted read-only at $ROOT_RO"
  fi
}

check_boot_ro() {
  e=$(mount_entry "$BOOT_DIR")
  if [ -n "$e" ] && has_opt ro "$(field 2 "$e")" "$(field 5 "$e")"; then
    report ok "$BOOT_DIR is mounted read-only"
  else
    report fail "$BOOT_DIR is not mounted read-only"
  fi
}

check_data_mount() {
  e=$(mount_entry "$DATA_MOUNT")
  DATA_SOURCE=$(field 4 "$e")
  if [ -n "$e" ] && [ "$(field 3 "$e")" = ext4 ] &&
    ! has_opt ro "$(field 2 "$e")" "$(field 5 "$e")"; then
    report ok "the data area is mounted read-write at $DATA_MOUNT"
  else
    DATA_SOURCE=""
    report fail "the data area is not mounted read-write at $DATA_MOUNT"
  fi
}

# One directory of the data area must be bound onto its target, from the same device.
check_bind() {
  e=$(mount_entry "$2")
  if [ -n "$DATA_SOURCE" ] && [ "$(field 4 "$e")" = "$DATA_SOURCE" ] && [ "$(field 1 "$e")" = "/$1" ]; then
    report ok "$2 is on the data area"
  else
    report fail "$2 is not on the data area"
  fi
}

check_binds() {
  home=$(kiosk_home)
  check_bind nm "$NM_DIR"
  if [ -n "$home" ]; then
    check_bind chromium "$home/.config/chromium"
    check_bind chromium-cache "$home/.cache/chromium"
  else
    report fail "the kiosk user is unknown, so the browser folders cannot be checked"
  fi
}

# Swap must be compressed memory only: a swap file would write to the card or fill the overlay.
check_swap() {
  other=$(awk 'NR > 1 && $1 !~ /^\/dev\/zram/ { print $1 }' "$SWAPS" 2> /dev/null)
  if [ -e "$SWAP_FILE" ] || [ -n "$other" ]; then
    report fail "swap is not memory only (restart once so the swap file is removed)"
  else
    report ok "swap is compressed memory only"
  fi
}

# Field 7 of the block statistics is the number of sectors written since the start. The
# partition is found by its device number, because the mount source can be a name such as
# /dev/root that has no entry in sysfs.
check_written() {
  for dir in "$ROOT_RO" "$BOOT_DIR"; do
    e=$(mount_entry "$dir")
    name=$(field 4 "$e")
    devno=$(field 6 "$e")
    sectors=""
    [ -n "$devno" ] && sectors=$(awk '{ print $7 }' "$SYS_DEV/$devno/stat" 2> /dev/null)
    if [ "$sectors" = 0 ]; then
      report ok "nothing written to $name since the start"
    else
      report fail "writes to ${name:-the partition at $dir} since the start: ${sectors:-unknown}"
    fi
  done
}

# Reads the running kernel line, not the file, which may have changed since the start.
check_boot_fsck() {
  overlay=no
  [ "$(field 3 "$(mount_entry /)")" = overlay ] && overlay=yes
  if has_word "$SKIP_WORD" "$PROC_CMDLINE"; then
    if [ "$overlay" = yes ]; then
      report ok "the start-up check leaves the system partition alone"
    else
      report fail "the start-up check is skipped on a writable system (run: sudo kinetofun-protect off)"
    fi
  elif [ "$overlay" = yes ]; then
    report fail "the start-up check writes to the system partition ($SKIP_WORD is missing from the kernel line)"
  else
    report ok "the start-up check of the system partition runs"
  fi
}

cmd_status() {
  configured=no
  grep -q "$OVERLAY_WORD" "$CMDLINE" 2> /dev/null && configured=yes
  check_overlay
  check_root_ro
  check_boot_ro
  check_data_mount
  check_binds
  check_swap
  check_boot_fsck
  check_written
  if [ "$FAILED" -eq 0 ]; then
    echo "Protected: the system and start-up partitions are read-only and unchanged since the start."
    return 0
  fi
  root_type=$(field 3 "$(mount_entry /)")
  if [ "$configured" = yes ] && [ "$root_type" != overlay ]; then
    echo "Switched on but not active: the overlay did not start at the last restart. Restart once more; if this repeats, read the start-up messages with: journalctl -b"
  elif [ "$configured" = no ] && [ "$root_type" != overlay ]; then
    echo "Protection is off."
  else
    echo "Protection is on but not every check holds: see the lines marked FAIL."
  fi
  return 1
}

# edit_cmdline SED_SCRIPT: edits the kernel command line. A read-only boot partition is made
# writable for the edit and read-only again afterwards, as raspi-config does.
edit_cmdline() {
  e=$(mount_entry "$BOOT_DIR")
  boot_ro=no
  has_opt ro "$(field 2 "$e")" "$(field 5 "$e")" && boot_ro=yes
  if [ "$boot_ro" = yes ]; then
    mount -o remount,rw "$BOOT_DIR" || return 1
  fi
  sed -i "$1" "$CMDLINE"
  rc=$?
  if [ "$boot_ro" = yes ]; then
    mount -o remount,ro "$BOOT_DIR" || echo "kinetofun-protect: could not make $BOOT_DIR read-only again" >&2
  fi
  return "$rc"
}

list_wifi() {
  echo "Saved Wi-Fi networks that will ship with this unit:"
  names=$(nmcli -t -f NAME,TYPE connection show 2> /dev/null | awk -F: '$2 == "802-11-wireless" { print "  " $1 }')
  if [ -n "$names" ]; then
    echo "$names"
  else
    echo "  none"
  fi
}

cmd_on() {
  [ "$(id -u)" -eq 0 ] || die "Run with sudo."
  [ -f "$MARKER" ] ||
    die "There is no data area ($MARKER is missing). Run setup.sh and restart first. If that was done, the reason is in /run/kinetofun-data.state and /run/kinetofun-datapart.log."
  if [ "$(field 3 "$(mount_entry /)")" = overlay ]; then
    echo "Protection is already active. Check it with: kinetofun-protect status"
    return 0
  fi
  grep -q "$ARM_WORD=" "$CMDLINE" 2> /dev/null &&
    die "The data area is still being set up. Restart once, then run this again."
  dpkg -s overlayroot > /dev/null 2>&1 || die "The overlayroot package is missing. Run setup.sh first."
  command -v raspi-config > /dev/null 2>&1 || die "raspi-config is missing."

  echo "Checking the data area and swap:"
  check_data_mount
  check_binds
  check_swap
  [ "$FAILED" -eq 0 ] || die "Not switched on: fix the lines marked FAIL first."

  list_wifi

  # Overlay first: if it fails, nothing has changed yet. enable_bootro only refuses while the
  # overlay is active, which it is not before the restart. It is not idempotent, hence the check.
  raspi-config nonint enable_overlayfs || die "Could not switch the overlay on."
  if [ "$(raspi-config nonint get_bootro_conf)" = 1 ]; then
    raspi-config nonint enable_bootro || die "Could not make $BOOT_DIR read-only. Switch the overlay off again with: sudo kinetofun-protect off"
  fi
  # After the overlay: a failure here leaves the check running, never a writable system without it.
  if ! has_word "$SKIP_WORD" "$CMDLINE"; then
    edit_cmdline "1 s/\$/ $SKIP_WORD/" ||
      die "Could not add $SKIP_WORD to $CMDLINE. Switch the overlay off again with: sudo kinetofun-protect off"
  fi

  grep "$BOOT_DIR" "$FSTAB" | grep -q "defaults.*,ro[ ,]" || die "$BOOT_DIR is not read-only in $FSTAB."
  grep -q "$OVERLAY_WORD" "$CMDLINE" || die "The overlay word is missing from $CMDLINE."
  has_word "$SKIP_WORD" "$CMDLINE" || die "$SKIP_WORD is missing from $CMDLINE."
  sync
  echo "Protection is switched on. Restart now (sudo reboot), then run: kinetofun-protect status"
}

cmd_off() {
  [ "$(id -u)" -eq 0 ] || die "Run with sudo."
  command -v raspi-config > /dev/null 2>&1 || die "raspi-config is missing."
  # Before the overlay: the start-up check must run again once the system is writable.
  if has_word "$SKIP_WORD" "$CMDLINE"; then
    edit_cmdline "1 { s/^$SKIP_RE //; s/ $SKIP_RE\$//; s/ $SKIP_RE / /g; }" ||
      die "Could not remove $SKIP_WORD from $CMDLINE."
  fi
  has_word "$SKIP_WORD" "$CMDLINE" && die "$SKIP_WORD is still in $CMDLINE."
  raspi-config nonint disable_overlayfs || die "Could not switch the overlay off."
  if grep -q "$OVERLAY_WORD" "$CMDLINE"; then
    die "The overlay word is still in $CMDLINE."
  fi
  sync
  echo "Protection is switched off. Restart now (sudo reboot)."
  echo "Anything changed since the last start was kept in memory and is lost at the restart."
  echo "$BOOT_DIR stays read-only after the restart: sudo mount -o remount,rw $BOOT_DIR"
}

case "${1:-}" in
  on) cmd_on ;;
  off) cmd_off ;;
  status) cmd_status ;;
  *)
    echo "Usage: kinetofun-protect on | off | status" >&2
    exit 2
    ;;
esac
