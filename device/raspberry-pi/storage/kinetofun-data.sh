#!/bin/sh
# Mounts the data area at every start and binds onto it what must survive a restart: the saved
# Wi-Fi networks and the kiosk browser profile. The area is checked first, repaired when it can
# be, and rebuilt (formatted, empty) when it cannot. The script never fails the start: it always
# exits 0 and reports through /run/kinetofun-data.state (ok, absent, rebuilt, failed) and the
# journal.
#
# The area is found by the PARTUUID in the marker file. With no marker it acts only while the
# kernel command line still carries the arming word and the start-up disk has a third partition
# (first time). It formats that partition only when it holds no signature at all. A partition
# with another signature is never touched.
#
# The environment variables below can move every path and the start-up partition. They exist for
# the tests only.
set -u

MARKER="${KF_MARKER:-/etc/kinetofun/datapart}"
DATA_MOUNT="${KF_DATA_MOUNT:-/var/lib/kinetofun}"
STATE_FILE="${KF_STATE_FILE:-/run/kinetofun-data.state}"
CMDLINE="${KF_CMDLINE:-/boot/firmware/cmdline.txt}"
BOOT_DIR="${KF_BOOT_DIR:-/boot/firmware}"
BOOT_SOURCE="${KF_BOOT_SOURCE:-}"
NM_DIR="${KF_NM_DIR:-/etc/NetworkManager/system-connections}"
KIOSK_USER="${KF_KIOSK_USER:-}"
DEVICE_WAIT="${KF_DEVICE_WAIT:-10}"
DATAPART_LOG="${KF_DATAPART_LOG:-/run/kinetofun-datapart.log}"
LABEL=kfdata
ARM_WORD=kinetofun.datapart

KIOSK_HOME=""
KIOSK_GROUP=""
RESULT=failed
REASON="did not finish"

log() { echo "kinetofun-data: $*"; }

set_result() {
  RESULT=$1
  REASON=$2
}

finish() {
  printf '%s\n' "$RESULT" > "$STATE_FILE.tmp" && mv -f "$STATE_FILE.tmp" "$STATE_FILE"
  log "state $RESULT ($REASON)"
  exit 0
}

# A start timeout or a stop must still leave a state behind.
trap 'RESULT=failed; REASON="stopped before it finished"; finish' TERM INT HUP

load_kiosk_user() {
  [ -n "$KIOSK_USER" ] || return 1
  KIOSK_HOME=$(getent passwd "$KIOSK_USER" | cut -d: -f6)
  KIOSK_GROUP=$(id -gn "$KIOSK_USER" 2>/dev/null)
  case "$KIOSK_HOME" in
    /?*) ;;
    *) return 1 ;;
  esac
  [ -n "$KIOSK_GROUP" ]
}

# Prints the device of the start-up partition's disk, partition 3.
startup_part3() {
  src=$BOOT_SOURCE
  [ -n "$src" ] || src=$(findmnt -n -o SOURCE "$BOOT_DIR" 2>/dev/null)
  [ -n "$src" ] || src=$(findmnt -n -o SOURCE / 2>/dev/null)
  name=${src#/dev/}
  [ -e "/sys/class/block/$name/partition" ] || return 1
  disk=$(basename "$(dirname "$(readlink -f "/sys/class/block/$name")")")
  case "$disk" in
    *[0-9]) part="${disk}p3" ;;
    *) part="${disk}3" ;;
  esac
  [ "$(cat "/sys/class/block/$part/partition" 2>/dev/null)" = 3 ] || return 1
  echo "/dev/$part"
}

find_by_partuuid() {
  if [ -b "/dev/disk/by-partuuid/$1" ]; then
    readlink -f "/dev/disk/by-partuuid/$1"
    return
  fi
  blkid -c /dev/null -t "PARTUUID=$1" -o device 2>/dev/null | sed -n 1p
}

# The device node can lag behind the kernel for a few seconds early in the start.
wait_for_node() {
  i=0
  while [ ! -b "$1" ]; do
    [ "$i" -ge "$DEVICE_WAIT" ] && return 1
    i=$((i + 1))
    sleep 1
  done
}

wait_for_partuuid() {
  i=0
  while :; do
    dev=$(find_by_partuuid "$1")
    if [ -n "$dev" ] && [ -b "$dev" ]; then
      echo "$dev"
      return 0
    fi
    [ "$i" -ge "$DEVICE_WAIT" ] && return 1
    i=$((i + 1))
    sleep 1
  done
}

# Prints none, kfdata (our ext4 file system) or other.
signature_kind() {
  if [ -z "$(wipefs --no-act "$1" 2>/dev/null)" ]; then
    echo none
    return
  fi
  if [ "$(blkid -c /dev/null -p -s TYPE -o value "$1" 2>/dev/null)" = ext4 ] &&
    [ "$(blkid -c /dev/null -p -s LABEL -o value "$1" 2>/dev/null)" = "$LABEL" ]; then
    echo kfdata
  else
    echo other
  fi
}

# Exit 0 and 1 mean clean or repaired; anything above is damage the preen mode could not fix.
check_fs() {
  e2fsck -p "$1" > /dev/null 2>&1
  rc=$?
  [ "$rc" -lt 4 ] && return 0
  log "check of $1 exited $rc, forcing a repair"
  e2fsck -fy "$1" > /dev/null 2>&1
  rc=$?
  [ "$rc" -lt 4 ]
}

make_fs() {
  mkfs.ext4 -F -q -L "$LABEL" -m 0 -e remount-ro "$1" > /dev/null 2>&1
}

# data=journal commits a file's new size and its new contents in one transaction. Under the
# default data=ordered, an append inside an already allocated block can reach the card as a
# larger size with zeros for contents when the power is cut, and Chromium's LevelDB stops
# reading a log at the first zero record, which silently drops every later save (pairing).
mount_data() {
  install -d -m 0755 "$DATA_MOUNT" &&
    mount -t ext4 -o noatime,nodev,nosuid,data=journal "$1" "$DATA_MOUNT"
}

make_layout() {
  install -d -o root -g root -m 0700 "$DATA_MOUNT/nm" &&
    install -d -o "$KIOSK_USER" -g "$KIOSK_GROUP" -m 0700 \
      "$DATA_MOUNT/chromium" "$DATA_MOUNT/chromium-cache"
}

# Keeps ownership and modes. Nothing is deleted until the copy has succeeded and been synced.
copy_originals() {
  if [ -d "$NM_DIR" ]; then
    cp -a "$NM_DIR/." "$DATA_MOUNT/nm/" || return 1
  fi
  if [ -d "$KIOSK_HOME/.config/chromium" ]; then
    cp -a "$KIOSK_HOME/.config/chromium/." "$DATA_MOUNT/chromium/" || return 1
  fi
  sync
}

# The originals hold a Wi-Fi password and the pairing secret. The cache is not copied: it
# refills from the network, and under the bind mount it would only waste space.
remove_originals() {
  [ -d "$NM_DIR" ] && find "$NM_DIR" -mindepth 1 -delete
  rm -rf -- "$KIOSK_HOME/.config/chromium" "$KIOSK_HOME/.cache/chromium"
}

# True when a copy of the Wi-Fi networks or the browser profile is still on the system under a
# target that is not bound yet. That happens only after a power cut between the marker and
# remove_originals; the data area holds the full copy by then.
has_leftovers() {
  for dir in "$NM_DIR" "$KIOSK_HOME/.config/chromium"; do
    mountpoint -q "$dir" && continue
    [ -n "$(find "$dir" -mindepth 1 -maxdepth 1 2> /dev/null | sed -n 1p)" ] && return 0
  done
  return 1
}

# The marker is the proof that the first-time copy is complete: written last, atomically.
write_marker() {
  install -d -m 0755 "$(dirname "$MARKER")" &&
    printf '%s\n' "$1" > "$MARKER.tmp" &&
    sync &&
    mv -f "$MARKER.tmp" "$MARKER" &&
    sync
}

# Binds a directory of the data area onto its target. Targets that live in memory on a protected
# system do not exist until created here.
bind_one() {
  src=$1
  target=$2
  mountpoint -q "$target" && return 0
  parent=$(dirname "$target")
  if [ "$parent" != "$KIOSK_HOME/.config" ] && [ "$parent" != "$KIOSK_HOME/.cache" ]; then
    install -d -m 0755 "$target" || return 1
  else
    [ -d "$parent" ] || install -d -o "$KIOSK_USER" -g "$KIOSK_GROUP" -m 0700 "$parent" || return 1
    [ -d "$target" ] || install -d -o "$KIOSK_USER" -g "$KIOSK_GROUP" -m 0700 "$target" || return 1
  fi
  mount --bind "$src" "$target"
}

bind_all() {
  ok=0
  bind_one "$DATA_MOUNT/nm" "$NM_DIR" || { log "bind of nm failed"; ok=1; }
  bind_one "$DATA_MOUNT/chromium" "$KIOSK_HOME/.config/chromium" || { log "bind of chromium failed"; ok=1; }
  bind_one "$DATA_MOUNT/chromium-cache" "$KIOSK_HOME/.cache/chromium" || { log "bind of chromium-cache failed"; ok=1; }
  return "$ok"
}

# Removes the arming word and nothing else from the one-line command line (which has no
# trailing newline and contains ";"). The boot partition is remounted writable only for the edit.
disarm() {
  [ -f "$CMDLINE" ] || return 0
  grep -q "$ARM_WORD=" "$CMDLINE" || return 0
  was_ro=no
  if mountpoint -q "$BOOT_DIR"; then
    case ",$(findmnt -n -o OPTIONS "$BOOT_DIR")," in
      *,ro,*) was_ro=yes ;;
    esac
  fi
  if [ "$was_ro" = yes ] && ! mount -o remount,rw "$BOOT_DIR"; then
    log "cannot make $BOOT_DIR writable to remove the arming word"
    return 1
  fi
  sed -i -e "s/ $ARM_WORD=[0-9]*//" -e "s/^$ARM_WORD=[0-9]* \{0,1\}//" "$CMDLINE"
  rc=$?
  sync
  [ "$was_ro" = yes ] && mount -o remount,ro "$BOOT_DIR"
  [ "$rc" -eq 0 ] && log "arming word removed"
  return "$rc"
}

# Start with a marker: check, repair or rebuild, mount, bind.
start_with_marker() {
  uuid=$(sed -n 1p "$MARKER")
  if [ -z "$uuid" ]; then
    set_result failed "marker is empty"
    return
  fi
  if ! load_kiosk_user; then
    set_result failed "kiosk user is not set or unknown (KF_KIOSK_USER)"
    return
  fi
  if ! dev=$(wait_for_partuuid "$uuid"); then
    set_result failed "partition $uuid not found"
    return
  fi
  result=ok
  if mountpoint -q "$DATA_MOUNT"; then
    reason="already mounted"
  elif check_fs "$dev" && mount_data "$dev"; then
    reason="checked and mounted"
  else
    log "cannot check or mount $dev, rebuilding it"
    umount "$DATA_MOUNT" 2> /dev/null
    if make_fs "$dev" && mount_data "$dev"; then
      result=rebuilt
      reason="rebuilt empty"
    else
      set_result failed "rebuild of $dev failed"
      return
    fi
  fi
  if ! make_layout; then
    set_result failed "cannot create the folders in the data area"
    return
  fi
  # After a rebuild the leftovers are the only copy left; they stay hidden under the binds.
  if [ "$result" = ok ] && has_leftovers; then
    remove_originals
    log "removed copies left on the system by an interrupted first start"
  fi
  if ! bind_all; then
    set_result failed "a bind mount failed"
    return
  fi
  set_result "$result" "$reason"
}

# Start without a marker: only the armed first time does anything.
start_first_time() {
  if ! grep -q "$ARM_WORD=" "$CMDLINE" 2> /dev/null; then
    set_result absent "no data area and not armed"
    return
  fi
  if ! dev=$(startup_part3) || ! wait_for_node "$dev"; then
    # The early partition step logs why it refused; repeat that here, where an operator looks.
    if [ -r "$DATAPART_LOG" ]; then
      tail -n 5 "$DATAPART_LOG" | while IFS= read -r line; do log "partition step: $line"; done
    fi
    set_result absent "armed but the start-up disk has no partition 3 (see $DATAPART_LOG)"
    return
  fi
  if ! load_kiosk_user; then
    set_result failed "kiosk user is not set or unknown (KF_KIOSK_USER)"
    return
  fi
  case "$(signature_kind "$dev")" in
    none)
      if ! make_fs "$dev"; then
        set_result failed "cannot create the file system on $dev"
        return
      fi
      ;;
    kfdata)
      # An earlier first time was cut short after the file system was made.
      if ! check_fs "$dev"; then
        set_result failed "$dev holds a $LABEL file system that cannot be repaired; not formatting it"
        return
      fi
      ;;
    *)
      set_result failed "$dev holds an unexpected signature; not touching it"
      return
      ;;
  esac
  if ! mountpoint -q "$DATA_MOUNT" && ! mount_data "$dev"; then
    set_result failed "cannot mount $dev"
    return
  fi
  # The copy gives the folders the modes of the originals; the layout sets them back.
  if ! make_layout || ! copy_originals || ! make_layout; then
    set_result failed "first copy failed; the originals were kept"
    return
  fi
  uuid=$(blkid -c /dev/null -s PARTUUID -o value "$dev" 2> /dev/null)
  if [ -z "$uuid" ] || ! write_marker "$uuid"; then
    set_result failed "cannot write the marker"
    return
  fi
  remove_originals
  if ! bind_all; then
    set_result failed "a bind mount failed"
    return
  fi
  set_result ok "first time: data area created and filled"
}

if [ -f "$MARKER" ]; then
  start_with_marker
else
  start_first_time
fi
[ -f "$MARKER" ] && ! disarm && log "arming word is still in $CMDLINE"
finish
