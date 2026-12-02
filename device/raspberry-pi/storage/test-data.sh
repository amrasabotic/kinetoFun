#!/bin/bash
# Tests kinetofun-data.sh on loop images and kinetofun-protect.sh status on fake mount tables.
# Needs root and loop devices (a privileged container). Prints one PASS or FAIL line per case and
# exits non-zero when any case fails.
#
#   docker run --rm --privileged -v "<path to this folder>:/kit:ro" <image> bash /kit/test-data.sh
set -u

KIT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORK=/tmp/kf-data-test
USER_NAME=kftest
HOME_DIR=/tmp/kf-test-home
NM=/tmp/kf-test-nm
DATA=$WORK/var-lib-kinetofun
MARKER=$WORK/etc/kinetofun/datapart
STATE=$WORK/state
BOOT=$WORK/boot
CMDLINE=$BOOT/cmdline.txt
PARTUUID=1234abcd-03
ARMED_LINE='console=serial0,115200 root=PARTUUID=1234abcd-02 ds=nocloud;i=rpi-imager-1 video=HDMI-A-1:1920x1080@60 kinetofun.datapart=4096'
CLEAN_LINE='console=serial0,115200 root=PARTUUID=1234abcd-02 ds=nocloud;i=rpi-imager-1 video=HDMI-A-1:1920x1080@60'

TOTAL=0
FAILS=0
CASE_NAME=""
CASE_FAILS=""
LOOP=""

start_case() {
  CASE_NAME=$1
  CASE_FAILS=""
}

# assert DESCRIPTION COMMAND...: records a failure when the command fails.
assert() {
  local what=$1
  shift
  "$@" > /dev/null 2>&1 || CASE_FAILS="$CASE_FAILS; $what"
}

end_case() {
  TOTAL=$((TOTAL + 1))
  if [[ -z "$CASE_FAILS" ]]; then
    echo "PASS $CASE_NAME"
  else
    FAILS=$((FAILS + 1))
    echo "FAIL $CASE_NAME${CASE_FAILS}"
    [[ -f "$WORK/out.log" ]] && sed 's/^/     | /' "$WORK/out.log"
  fi
}

unmount_all() {
  local m
  for m in "$HOME_DIR/.cache/chromium" "$HOME_DIR/.config/chromium" "$NM" "$DATA" "$BOOT"; do
    mountpoint -q "$m" && { umount "$m" 2> /dev/null || umount -l "$m"; }
  done
  return 0
}

cleanup_disk() {
  unmount_all
  if [[ -n "$LOOP" ]]; then
    losetup -d "$LOOP" 2> /dev/null
    LOOP=""
  fi
}

trap 'cleanup_disk; rm -rf "$WORK" "$HOME_DIR" "$NM"' EXIT

# Builds a 300 MiB image with a dos table and loop device nodes for its partitions (a container
# has no udev to create them). Argument: 3 for a data partition, 2 for none.
new_disk() {
  local parts=${1:-3} p name dev
  cleanup_disk
  rm -rf "$WORK"
  mkdir -p "$WORK" "$BOOT"
  truncate -s 300M "$WORK/disk.img"
  {
    echo "label: dos"
    echo "label-id: 0x1234abcd"
    echo "unit: sectors"
    echo "start=2048, size=32768, type=c"
    echo "start=34816, size=32768, type=83"
    [[ $parts -eq 3 ]] && echo "start=67584, size=546816, type=83"
  } | sfdisk -q "$WORK/disk.img" > /dev/null || return 1
  LOOP=$(losetup -fP --show "$WORK/disk.img") || return 1
  for ((p = 1; p <= parts; p++)); do
    name="$(basename "$LOOP")p$p"
    dev="$LOOP"p$p
    if [[ ! -b "$dev" ]]; then
      mknod "$dev" b "$(cut -d: -f1 "/sys/class/block/$name/dev")" "$(cut -d: -f2 "/sys/class/block/$name/dev")"
    fi
  done
}

# A unit as it is before the first time: Wi-Fi keyfiles, a browser profile with an owner and
# modes, a cache, and the command line with the arming word.
new_unit() {
  rm -rf "$HOME_DIR" "$NM"
  mkdir -p "$NM" "$HOME_DIR/.config/chromium/Default" "$HOME_DIR/.cache/chromium/Cache" "$(dirname "$MARKER")"
  printf 'ssid=Home\n' > "$NM/a.nmconnection"
  printf 'ssid=Work\n' > "$NM/b.nmconnection"
  chmod 0600 "$NM"/*.nmconnection
  printf '{}' > "$HOME_DIR/.config/chromium/Local State"
  printf '{}' > "$HOME_DIR/.config/chromium/Default/Preferences"
  printf 'x' > "$HOME_DIR/.config/chromium/Default/Cookies"
  chmod 0600 "$HOME_DIR/.config/chromium/Local State"
  chmod 0644 "$HOME_DIR/.config/chromium/Default/Preferences"
  chmod 0640 "$HOME_DIR/.config/chromium/Default/Cookies"
  chmod 0700 "$HOME_DIR/.config/chromium"
  printf 'cache' > "$HOME_DIR/.cache/chromium/Cache/f"
  chown -R "$USER_NAME:$USER_NAME" "$HOME_DIR"
  printf '%s' "$ARMED_LINE" > "$CMDLINE"
}

run_data() {
  env KF_MARKER="$MARKER" KF_DATA_MOUNT="$DATA" KF_STATE_FILE="$STATE" KF_CMDLINE="$CMDLINE" \
    KF_BOOT_DIR="$BOOT" KF_BOOT_SOURCE="${BOOT_SOURCE:-${LOOP}p1}" KF_NM_DIR="$NM" \
    KF_KIOSK_USER="$USER_NAME" KF_DEVICE_WAIT=1 KF_DATAPART_LOG="$WORK/datapart.log" \
    sh "$KIT/kinetofun-data.sh" > "$WORK/out.log" 2>&1
  RC=$?
  assert "script exits 0" test "$RC" -eq 0
}

state_is() { [[ "$(cat "$STATE" 2> /dev/null)" == "$1" ]]; }
fs_uuid() { blkid -c /dev/null -p -s UUID -o value "${LOOP}p3"; }
fs_label() { blkid -c /dev/null -p -s LABEL -o value "${LOOP}p3"; }
mode_of() { [[ "$(stat -c '%U:%G %a' "$1")" == "$2" ]]; }
head_sum() { dd if="${LOOP}p3" bs=1M count=2 2> /dev/null | sha256sum; }

# Common "first time done" checks used by several cases.
first_time_new_unit() {
  new_disk 3 && new_unit
}

test_first_mount_when_armed() {
  start_case "first mount when armed"
  first_time_new_unit
  run_data
  assert "state ok" state_is ok
  assert "label kfdata" test "$(fs_label)" = kfdata
  assert "data area mounted" mountpoint -q "$DATA"
  assert "data area mounted rw with nosuid,nodev" bash -c "findmnt -n -o OPTIONS '$DATA' | grep -q nosuid"
  assert "data area journals file contents" bash -c "findmnt -n -o OPTIONS '$DATA' | grep -q data=journal"
  assert "marker holds the PARTUUID" test "$(cat "$MARKER")" = "$PARTUUID"
  assert "arming word removed" bash -c "! grep -q kinetofun.datapart '$CMDLINE'"
  assert "rest of the line kept" test "$(cat "$CMDLINE")" = "$CLEAN_LINE"
  end_case
  cleanup_disk
}

test_bind_mounts_and_copy() {
  start_case "bind mounts and the one-time copy"
  first_time_new_unit
  run_data
  assert "nm bound" mountpoint -q "$NM"
  assert "chromium bound" mountpoint -q "$HOME_DIR/.config/chromium"
  assert "chromium-cache bound" mountpoint -q "$HOME_DIR/.cache/chromium"
  assert "keyfile visible" test -f "$NM/a.nmconnection"
  assert "profile visible" test -f "$HOME_DIR/.config/chromium/Local State"
  assert "keyfile owner and mode kept" mode_of "$DATA/nm/a.nmconnection" "root:root 600"
  assert "nm folder is root 0700" mode_of "$DATA/nm" "root:root 700"
  assert "profile owner and mode kept" mode_of "$DATA/chromium/Local State" "$USER_NAME:$USER_NAME 600"
  assert "profile file 0640 kept" mode_of "$DATA/chromium/Default/Cookies" "$USER_NAME:$USER_NAME 640"
  assert "profile folder is the user's 0700" mode_of "$DATA/chromium" "$USER_NAME:$USER_NAME 700"
  assert "cache folder is the user's 0700" mode_of "$DATA/chromium-cache" "$USER_NAME:$USER_NAME 700"
  assert "cache was not copied" bash -c "[[ -z \"\$(ls -A '$DATA/chromium-cache')\" ]]"
  unmount_all_binds
  assert "keyfiles removed from the system" bash -c "[[ -z \"\$(ls -A '$NM')\" ]]"
  assert "profile removed from the system" bash -c "[[ -z \"\$(ls -A '$HOME_DIR/.config/chromium')\" ]]"
  assert "cache removed from the system" test ! -e "$HOME_DIR/.cache/chromium/Cache"
  end_case
  cleanup_disk
}

unmount_all_binds() {
  local m
  for m in "$HOME_DIR/.cache/chromium" "$HOME_DIR/.config/chromium" "$NM"; do
    mountpoint -q "$m" && umount "$m"
  done
  return 0
}

# Runs the first time and then removes every mount, as a restart would.
after_first_time() {
  first_time_new_unit
  run_data
  unmount_all_binds
  umount "$DATA"
  printf '%s' "$ARMED_LINE" > "$CMDLINE"
}

test_normal_mount() {
  start_case "normal mount"
  after_first_time
  local uuid
  uuid=$(fs_uuid)
  printf '%s' "$CLEAN_LINE" > "$CMDLINE"
  run_data
  assert "state ok" state_is ok
  assert "file system not recreated" test "$(fs_uuid)" = "$uuid"
  assert "keyfile still there" test -f "$NM/a.nmconnection"
  assert "profile still there" test -f "$HOME_DIR/.config/chromium/Local State"
  assert "all three bind mounts" bash -c "mountpoint -q '$NM' && mountpoint -q '$HOME_DIR/.config/chromium' && mountpoint -q '$HOME_DIR/.cache/chromium'"
  end_case
  cleanup_disk
}

test_leftovers_removed() {
  start_case "copies left by a cut after the marker are removed at the next start"
  after_first_time
  printf '%s' "$CLEAN_LINE" > "$CMDLINE"
  printf 'ssid=Home\n' > "$NM/a.nmconnection"
  mkdir -p "$HOME_DIR/.config/chromium/Default"
  printf '{}' > "$HOME_DIR/.config/chromium/Local State"
  run_data
  assert "state ok" state_is ok
  assert "names the clean-up" grep -q "removed copies left" "$WORK/out.log"
  assert "data area copy still visible" test -f "$NM/b.nmconnection"
  unmount_all_binds
  assert "keyfile removed from the system" bash -c "[[ -z \"\$(ls -A '$NM')\" ]]"
  assert "profile removed from the system" test ! -e "$HOME_DIR/.config/chromium/Local State"
  end_case
  cleanup_disk
}

test_normal_start_keeps_the_system_untouched() {
  start_case "a normal start removes nothing from the system"
  after_first_time
  printf '%s' "$CLEAN_LINE" > "$CMDLINE"
  run_data
  assert "no clean-up logged" bash -c "! grep -q 'removed copies left' '$WORK/out.log'"
  end_case
  cleanup_disk
}

test_missing_bind_targets() {
  start_case "bind targets that do not exist yet are created"
  after_first_time
  printf '%s' "$CLEAN_LINE" > "$CMDLINE"
  rm -rf "$HOME_DIR/.config" "$HOME_DIR/.cache" "$NM"
  run_data
  assert "state ok" state_is ok
  assert "keyfile visible" test -f "$NM/a.nmconnection"
  assert "profile visible" test -f "$HOME_DIR/.config/chromium/Local State"
  assert "cache bound" mountpoint -q "$HOME_DIR/.cache/chromium"
  assert "parent folder belongs to the user" mode_of "$HOME_DIR/.config" "$USER_NAME:$USER_NAME 700"
  end_case
  cleanup_disk
}

test_damaged_superblock() {
  start_case "damaged superblock is repaired"
  after_first_time
  local uuid
  uuid=$(fs_uuid)
  printf '%s' "$CLEAN_LINE" > "$CMDLINE"
  dd if=/dev/zero of="${LOOP}p3" bs=1024 seek=1 count=1 conv=notrunc 2> /dev/null
  run_data
  assert "state ok" state_is ok
  assert "same file system (repaired, not rebuilt)" test "$(fs_uuid)" = "$uuid"
  assert "keyfile survived" test -f "$NM/a.nmconnection"
  assert "profile survived" test -f "$HOME_DIR/.config/chromium/Local State"
  end_case
  cleanup_disk
}

test_zeroed_start_is_rebuilt() {
  start_case "first 64 MiB zeroed is rebuilt"
  after_first_time
  local uuid
  uuid=$(fs_uuid)
  printf '%s' "$CLEAN_LINE" > "$CMDLINE"
  dd if=/dev/zero of="${LOOP}p3" bs=1M count=64 conv=notrunc 2> /dev/null
  run_data
  assert "state rebuilt" state_is rebuilt
  assert "new file system" test "$(fs_uuid)" != "$uuid"
  assert "label kfdata" test "$(fs_label)" = kfdata
  assert "data area mounted" mountpoint -q "$DATA"
  assert "three bind mounts" bash -c "mountpoint -q '$NM' && mountpoint -q '$HOME_DIR/.config/chromium' && mountpoint -q '$HOME_DIR/.cache/chromium'"
  assert "old keyfiles are gone" test ! -e "$NM/a.nmconnection"
  assert "empty folders are usable" mode_of "$DATA/chromium" "$USER_NAME:$USER_NAME 700"
  assert "marker kept" test "$(cat "$MARKER")" = "$PARTUUID"
  end_case
  cleanup_disk
}

test_resume_with_existing_filesystem() {
  start_case "resume with a kfdata file system and no marker"
  first_time_new_unit
  mkfs.ext4 -F -q -L kfdata -U 11111111-2222-3333-4444-555555555555 "${LOOP}p3" > /dev/null 2>&1
  mkdir -p "$WORK/m"
  mount "${LOOP}p3" "$WORK/m" && mkdir -p "$WORK/m/nm" && printf 'kept' > "$WORK/m/nm/earlier" && umount "$WORK/m"
  run_data
  assert "state ok" state_is ok
  assert "file system not recreated" test "$(fs_uuid)" = 11111111-2222-3333-4444-555555555555
  assert "earlier data kept" test -f "$DATA/nm/earlier"
  assert "marker written" test "$(cat "$MARKER")" = "$PARTUUID"
  assert "keyfile copied" test -f "$DATA/nm/a.nmconnection"
  assert "profile copied" test -f "$DATA/chromium/Local State"
  assert "arming word removed" bash -c "! grep -q kinetofun.datapart '$CMDLINE'"
  end_case
  cleanup_disk
}

# A partition with any other signature must never be formatted.
test_foreign_signature() {
  local kind=$1
  start_case "foreign signature ($kind) and no marker is left alone"
  first_time_new_unit
  case "$kind" in
    ext4) mkfs.ext4 -F -q -L other "${LOOP}p3" > /dev/null 2>&1 ;;
    vfat) mkfs.vfat "${LOOP}p3" > /dev/null 2>&1 ;;
  esac
  local before
  before=$(head_sum)
  run_data
  assert "state failed" state_is failed
  assert "partition unchanged" test "$(head_sum)" = "$before"
  assert "no marker" test ! -e "$MARKER"
  assert "not mounted" bash -c "! mountpoint -q '$DATA'"
  assert "originals kept" test -f "$NM/a.nmconnection"
  assert "profile kept" test -f "$HOME_DIR/.config/chromium/Local State"
  assert "still armed" grep -q kinetofun.datapart "$CMDLINE"
  end_case
  cleanup_disk
}

test_marker_removes_arming_word() {
  start_case "marker plus arming word removes only the word"
  after_first_time
  printf '%s' "$ARMED_LINE" > "$CMDLINE"
  run_data
  assert "state ok" state_is ok
  assert "word removed, rest byte-identical, no newline added" cmp "$CMDLINE" <(printf '%s' "$CLEAN_LINE")

  unmount_all_binds
  umount "$DATA"
  printf '%s\n' "console=tty1 ds=nocloud;i=x kinetofun.datapart=4096 loglevel=3" > "$CMDLINE"
  run_data
  assert "word in the middle, trailing newline kept" cmp "$CMDLINE" <(printf '%s\n' "console=tty1 ds=nocloud;i=x loglevel=3")

  unmount_all_binds
  umount "$DATA"
  printf '%s' "$ARMED_LINE" > "$CMDLINE"
  mount -t tmpfs tmpfs "$BOOT"
  printf '%s' "$ARMED_LINE" > "$CMDLINE"
  mount -o remount,ro "$BOOT"
  run_data
  assert "read-only boot partition: word removed" cmp "$CMDLINE" <(printf '%s' "$CLEAN_LINE")
  assert "read-only boot partition: mounted read-only again" bash -c "findmnt -n -o OPTIONS '$BOOT' | tr ',' '\n' | grep -qx ro"
  end_case
  cleanup_disk
}

test_not_armed() {
  start_case "no marker and not armed does nothing"
  first_time_new_unit
  printf '%s' "$CLEAN_LINE" > "$CMDLINE"
  local before
  before=$(head_sum)
  run_data
  assert "state absent" state_is absent
  assert "partition unchanged" test "$(head_sum)" = "$before"
  assert "no marker" test ! -e "$MARKER"
  assert "nothing mounted" bash -c "! mountpoint -q '$DATA' && ! mountpoint -q '$NM'"
  assert "originals kept" test -f "$NM/a.nmconnection"
  end_case
  cleanup_disk
}

test_armed_without_partition_three() {
  start_case "armed but no partition 3 is absent"
  new_disk 2 && new_unit
  printf 'nothing changed: less than 1024 MiB of room\n' > "$WORK/datapart.log"
  run_data
  assert "repeats the partition step's reason" grep -q "partition step: nothing changed: less than" "$WORK/out.log"
  assert "state absent" state_is absent
  assert "no marker" test ! -e "$MARKER"
  assert "originals kept" test -f "$NM/a.nmconnection"
  assert "still armed" grep -q kinetofun.datapart "$CMDLINE"
  end_case
  cleanup_disk
}

test_marker_without_partition() {
  start_case "marker naming a missing partition fails without stopping"
  new_disk 2 && new_unit
  printf '%s\n' "deadbeef-03" > "$MARKER"
  printf '%s' "$CLEAN_LINE" > "$CMDLINE"
  run_data
  assert "state failed" state_is failed
  assert "nothing mounted" bash -c "! mountpoint -q '$DATA' && ! mountpoint -q '$NM'"
  assert "originals untouched" test -f "$NM/a.nmconnection"
  end_case
  cleanup_disk
}

# kinetofun-protect.sh status on a fake system, built from files.
protect_fixture() {
  local root=$1 swap=$2 stat=$3 source=${4:-/dev/mmcblk0p2}
  rm -rf "$WORK/p"
  mkdir -p "$WORK/p/sys/179:1" "$WORK/p/sys/179:2"
  cat > "$WORK/p/mountinfo" << EOF
$root
21 20 179:2 / /media/root-ro ro,noatime shared:1 - ext4 $source ro
22 20 179:1 / /boot/firmware ro,relatime - vfat /dev/mmcblk0p1 ro
23 20 179:3 / /var/lib/kinetofun rw,noatime - ext4 /dev/mmcblk0p3 rw,errors=remount-ro
24 20 179:3 /nm /etc/NetworkManager/system-connections rw,noatime - ext4 /dev/mmcblk0p3 rw,errors=remount-ro
25 20 179:3 /chromium /home/kineto/.config/chromium rw,noatime - ext4 /dev/mmcblk0p3 rw,errors=remount-ro
26 20 179:3 /chromium-cache /home/kineto/.cache/chromium rw,noatime - ext4 /dev/mmcblk0p3 rw,errors=remount-ro
EOF
  printf 'Filename Type Size Used Priority\n%s partition 2097152 0 5\n' "$swap" > "$WORK/p/swaps"
  printf '1 0 8 1 0 0 %s 0 0 0 0 0 0 0 0 0 0\n' "$stat" > "$WORK/p/sys/179:2/stat"
  printf '1 0 8 1 0 0 0 0 0 0 0 0 0 0 0 0 0\n' > "$WORK/p/sys/179:1/stat"
  printf '%s' "overlayroot=tmpfs $CLEAN_LINE fsck.mode=skip" > "$WORK/p/cmdline-on.txt"
  printf '%s' "$CLEAN_LINE" > "$WORK/p/cmdline-off.txt"
  # The running kernel line, as /proc/cmdline shows it: the firmware adds words in front.
  printf 'reboot=w %s\n' "overlayroot=tmpfs $CLEAN_LINE fsck.mode=skip" > "$WORK/p/proc-on.txt"
  printf 'reboot=w %s\n' "overlayroot=tmpfs $CLEAN_LINE" > "$WORK/p/proc-noskip.txt"
  printf 'reboot=w %s\n' "$CLEAN_LINE" > "$WORK/p/proc-off.txt"
}

# run_status CMDLINE_FILE [PROC_CMDLINE_FILE]
run_status() {
  env KF_MOUNTINFO="$WORK/p/mountinfo" KF_CMDLINE="$WORK/p/$1" KF_PROC_CMDLINE="$WORK/p/${2:-proc-on.txt}" \
    KF_SWAPS="$WORK/p/swaps" KF_SWAP_FILE="$WORK/p/no-swap-file" KF_SYS_DEV="$WORK/p/sys" \
    KF_KIOSK_HOME=/home/kineto sh "$KIT/kinetofun-protect.sh" status > "$WORK/out.log" 2>&1
  RC=$?
}

OVERLAY_ROOT='20 1 0:50 / / rw - overlay overlayroot rw,lowerdir=/media/root-ro'
PLAIN_ROOT='20 1 179:2 / / rw,noatime - ext4 /dev/mmcblk0p2 rw'

test_status_all_hold() {
  start_case "protect status: all hold exits 0"
  mkdir -p "$WORK"
  protect_fixture "$OVERLAY_ROOT" /dev/zram0 0
  run_status cmdline-on.txt
  assert "exit 0" test "$RC" -eq 0
  assert "says protected" grep -q "^Protected" "$WORK/out.log"
  end_case
}

test_status_other_source_names() {
  start_case "protect status: root mounted as /dev/root or by PARTUUID still exits 0"
  local source
  for source in /dev/root /dev/disk/by-partuuid/d8ace66e-02; do
    protect_fixture "$OVERLAY_ROOT" /dev/zram0 0 "$source"
    run_status cmdline-on.txt
    assert "exit 0 with $source" test "$RC" -eq 0
  done
  protect_fixture "$OVERLAY_ROOT" /dev/zram0 8 /dev/root
  run_status cmdline-on.txt
  assert "writes still fail with /dev/root" test "$RC" -eq 1
  end_case
}

test_status_switched_on_not_active() {
  start_case "protect status: switched on but not active exits 1"
  protect_fixture "$PLAIN_ROOT" /dev/zram0 0
  run_status cmdline-on.txt
  assert "exit 1" test "$RC" -eq 1
  assert "names the case" grep -q "Switched on but not active" "$WORK/out.log"
  end_case
}

test_status_off() {
  start_case "protect status: switched off exits 1"
  protect_fixture "$PLAIN_ROOT" /dev/zram0 0
  run_status cmdline-off.txt proc-off.txt
  assert "exit 1" test "$RC" -eq 1
  assert "says off" grep -q "Protection is off" "$WORK/out.log"
  assert "start-up check runs" grep -q "ok    the start-up check of the system partition runs" "$WORK/out.log"
  end_case
}

test_status_boot_fsck() {
  start_case "protect status: the start-up check must be skipped only on a protected system"
  protect_fixture "$OVERLAY_ROOT" /dev/zram0 0
  run_status cmdline-on.txt proc-noskip.txt
  assert "overlay without the skip word exits 1" test "$RC" -eq 1
  assert "names the missing word" grep -q "FAIL  the start-up check writes .*fsck.mode=skip" "$WORK/out.log"
  protect_fixture "$PLAIN_ROOT" /dev/zram0 0
  run_status cmdline-off.txt proc-on.txt
  assert "skip on a writable system exits 1" test "$RC" -eq 1
  assert "names the case" grep -q "FAIL  the start-up check is skipped on a writable system" "$WORK/out.log"
  end_case
}

# kinetofun-protect.sh off with a stand-in raspi-config that removes the overlay word, as the real
# one does. The boot partition in the fixture is read-write, so no remount happens.
test_off_removes_skip_word() {
  start_case "protect off: removes fsck.mode=skip wherever it stands, and the overlay word"
  local line expect="console=tty1 root=PARTUUID=d8ace66e-02 rootwait quiet"
  protect_fixture "$PLAIN_ROOT" /dev/zram0 0
  sed -i 's#/boot/firmware ro,relatime - vfat /dev/mmcblk0p1 ro#/boot/firmware rw,relatime - vfat /dev/mmcblk0p1 rw#' "$WORK/p/mountinfo"
  mkdir -p "$WORK/p/bin"
  cat > "$WORK/p/bin/raspi-config" << 'EOF'
#!/bin/sh
[ "$1 $2" = "nonint disable_overlayfs" ] && sed -i "s/\(.*\)overlayroot=tmpfs \(.*\)/\1\2/" "$KF_CMDLINE"
EOF
  chmod +x "$WORK/p/bin/raspi-config"
  for line in \
    "overlayroot=tmpfs console=tty1 root=PARTUUID=d8ace66e-02 rootwait quiet fsck.mode=skip" \
    "overlayroot=tmpfs console=tty1 root=PARTUUID=d8ace66e-02 fsck.mode=skip rootwait quiet" \
    "fsck.mode=skip overlayroot=tmpfs console=tty1 root=PARTUUID=d8ace66e-02 rootwait quiet" \
    "overlayroot=tmpfs console=tty1 root=PARTUUID=d8ace66e-02 rootwait quiet"; do
    printf '%s\n' "$line" > "$WORK/p/cmdline.txt"
    env PATH="$WORK/p/bin:$PATH" KF_MOUNTINFO="$WORK/p/mountinfo" KF_CMDLINE="$WORK/p/cmdline.txt" \
      sh "$KIT/kinetofun-protect.sh" off > "$WORK/out.log" 2>&1
    RC=$?
    assert "exit 0 for: $line" test "$RC" -eq 0
    assert "clean line for: $line" test "$(cat "$WORK/p/cmdline.txt")" = "$expect"
  done
  end_case
}

test_status_writes_and_swap() {
  start_case "protect status: written sectors and a swap file fail"
  protect_fixture "$OVERLAY_ROOT" /dev/zram0 8
  run_status cmdline-on.txt
  assert "a written sector fails" test "$RC" -eq 1
  assert "names the partition" grep -q "mmcblk0p2" "$WORK/out.log"
  protect_fixture "$OVERLAY_ROOT" /var/swap 0
  run_status cmdline-on.txt
  assert "a swap file fails" test "$RC" -eq 1
  assert "swap line is FAIL" grep -q "FAIL  swap" "$WORK/out.log"
  end_case
}

if [[ $EUID -ne 0 ]]; then echo "Run as root in a privileged container." >&2; exit 2; fi

id "$USER_NAME" > /dev/null 2>&1 || useradd -M -d "$HOME_DIR" -s /usr/sbin/nologin "$USER_NAME"

test_first_mount_when_armed
test_bind_mounts_and_copy
test_normal_mount
test_leftovers_removed
test_normal_start_keeps_the_system_untouched
test_missing_bind_targets
test_damaged_superblock
test_zeroed_start_is_rebuilt
test_resume_with_existing_filesystem
test_foreign_signature ext4
test_foreign_signature vfat
test_marker_removes_arming_word
test_not_armed
test_armed_without_partition_three
test_marker_without_partition
test_status_all_hold
test_status_other_source_names
test_status_switched_on_not_active
test_status_off
test_status_boot_fsck
test_off_removes_skip_word
test_status_writes_and_swap

echo "$((TOTAL - FAILS)) of $TOTAL cases passed"
[[ $FAILS -eq 0 ]]
