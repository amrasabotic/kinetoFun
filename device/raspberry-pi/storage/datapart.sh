#!/bin/sh
# Data partition step for the initramfs. Sourced by the premount script and
# by the tests; sourcing it defines functions and runs nothing.
#
# The step is armed by the kernel parameter kinetofun.datapart=<MiB>. It
# shrinks the system partition (ext4, partition 2) so that the last <MiB> of
# the card, aligned down to 1 MiB, becomes partition 3 (type 83). Partition 3
# is left without a file system, its first MiB zeroed; the data service
# creates the file system.
#
# Rules:
#  - Nothing is written unless every precondition holds (see kfdp_apply).
#  - Every path returns 0. A refusal or a failure is logged and the boot
#    continues; the step stays armed and is tried again at the next boot.
#  - Device names are derived from the root device, never hard-coded.
#
# The caller may define kfdp_say <level> <message> before sourcing (levels:
# info, warn). Overrides for tests: KFDP_CMDLINE, KFDP_DEVDIR, KFDP_WAIT,
# KFDP_ROOT_WAIT, KFDP_TMP.

KFDP_CMDLINE=${KFDP_CMDLINE:-/proc/cmdline}
KFDP_DEVDIR=${KFDP_DEVDIR:-/dev}
KFDP_WAIT=${KFDP_WAIT:-5}
KFDP_ROOT_WAIT=${KFDP_ROOT_WAIT:-30}
KFDP_TMP=${KFDP_TMP:-/run}

# Sectors per MiB; the data partition starts on this boundary.
KFDP_ALIGN=2048
# The file system is shrunk to this many sectors (16 MiB) below the new
# partition size and grown to fill it only after the kernel has confirmed
# the new table.
KFDP_FS_MARGIN=32768
# Free space that must remain above the file system's minimum size.
KFDP_MIN_ROOM_MIB=1024
# e2fsck treats a clock before this time (1 January 2010) as unset.
KFDP_SANE_CLOCK=1262322000

if ! command -v kfdp_say >/dev/null 2>&1; then
	kfdp_say() {
		printf 'kinetofun-datapart: %s: %s\n' "$1" "$2" >&2
	}
fi

kfdp_info() { kfdp_say info "$*"; }
kfdp_warn() { kfdp_say warn "$*"; }

# Expected reason for doing nothing.
kfdp_refuse() {
	kfdp_say info "nothing changed: $*"
	return 1
}

# Unexpected failure; $* says what state it leaves behind.
kfdp_fail() {
	kfdp_say warn "$*"
	return 1
}

# Value of a kernel command line parameter ($1 is a sed-escaped name).
kfdp_cmdline_value() {
	tr ' ' '\n' <"$KFDP_CMDLINE" 2>/dev/null | sed -n "s/^$1=//p" | tail -n 1
}

# The vendor's first-boot resize grows the system partition when " resize"
# is on the command line; the table must not change in that boot.
kfdp_first_boot_resize() {
	kfdp_cl=$(cat "$KFDP_CMDLINE" 2>/dev/null)
	case " $kfdp_cl" in
	*" resize"*) return 0 ;;
	esac
	return 1
}

kfdp_is_number() {
	case $1 in
	'' | *[!0-9]*) return 1 ;;
	esac
	[ ${#1} -le 15 ]
}

# True when the node for the block device $1 exists and carries the device
# number the kernel reports. Partitions of disks with dynamic minors get new
# numbers whenever the table is re-read, which leaves old nodes pointing at
# nothing.
kfdp_node_ok() {
	[ -b "$KFDP_DEVDIR/$1" ] || return 1
	kfdp_no_want=$(cat "/sys/class/block/$1/dev" 2>/dev/null) || return 0
	kfdp_no_have=$(stat -c '%t:%T' "$KFDP_DEVDIR/$1" 2>/dev/null) || return 0
	kfdp_no_have=$((0x${kfdp_no_have%%:*})):$((0x${kfdp_no_have##*:}))
	[ "$kfdp_no_have" = "$kfdp_no_want" ]
}

# Makes sure the block device node $1 (a name) exists and is current. Waits
# for the device manager first; falls back to mknod when sysfs knows the
# device.
kfdp_ensure_node() {
	kfdp_en_name=$1
	kfdp_en_i=0
	while ! kfdp_node_ok "$kfdp_en_name" && [ "$kfdp_en_i" -lt "$KFDP_WAIT" ]; do
		sleep 1
		kfdp_en_i=$((kfdp_en_i + 1))
	done
	kfdp_node_ok "$kfdp_en_name" && return 0
	[ -r "/sys/class/block/$kfdp_en_name/dev" ] || return 1
	kfdp_en_mm=$(cat "/sys/class/block/$kfdp_en_name/dev")
	rm -f "$KFDP_DEVDIR/$kfdp_en_name"
	mknod "$KFDP_DEVDIR/$kfdp_en_name" b "${kfdp_en_mm%%:*}" "${kfdp_en_mm##*:}" 2>/dev/null || return 1
	[ -b "$KFDP_DEVDIR/$kfdp_en_name" ] || return 1
	kfdp_info "created missing device node $kfdp_en_name"
}

# Sets kfdp_root_dev to the root partition's device path for a root= value.
# Waits up to KFDP_ROOT_WAIT seconds; never stops the boot. The result is a
# variable, not output: the caller's logger may print to standard output.
kfdp_find_root() {
	kfdp_fr_spec=$1
	kfdp_fr_i=0
	case $kfdp_fr_spec in
	/dev/*) kfdp_fr_name=${kfdp_fr_spec##*/} ;;
	PARTUUID=*)
		kfdp_fr_link=/dev/disk/by-partuuid/$(printf '%s' "${kfdp_fr_spec#PARTUUID=}" | tr 'A-F' 'a-f')
		[ "$KFDP_DEVDIR" = /dev ] || kfdp_fr_link=$KFDP_DEVDIR/disk/by-partuuid/${kfdp_fr_link##*/}
		kfdp_fr_name=
		while [ -z "$kfdp_fr_name" ]; do
			if [ -L "$kfdp_fr_link" ]; then
				kfdp_fr_name=$(readlink "$kfdp_fr_link")
				kfdp_fr_name=${kfdp_fr_name##*/}
				break
			fi
			[ "$kfdp_fr_i" -lt "$KFDP_ROOT_WAIT" ] || return 1
			sleep 1
			kfdp_fr_i=$((kfdp_fr_i + 1))
		done
		;;
	*)
		kfdp_fr_dev=$(findfs "$kfdp_fr_spec" 2>/dev/null) || return 1
		kfdp_fr_name=${kfdp_fr_dev##*/}
		;;
	esac
	[ -n "$kfdp_fr_name" ] || return 1
	while [ ! -d "/sys/class/block/$kfdp_fr_name" ]; do
		[ "$kfdp_fr_i" -lt "$KFDP_ROOT_WAIT" ] || return 1
		sleep 1
		kfdp_fr_i=$((kfdp_fr_i + 1))
	done
	kfdp_ensure_node "$kfdp_fr_name" || return 1
	kfdp_root_dev=$KFDP_DEVDIR/$kfdp_fr_name
}

# Logs the first lines of a command's output, prefixed with $1.
kfdp_log_text() {
	[ -n "$2" ] || return 0
	printf '%s\n' "$2" | head -n 20 | while IFS= read -r kfdp_lt_line; do
		kfdp_info "$1: $kfdp_lt_line"
	done
}

# Runs a command and logs its output; returns the command's status.
kfdp_logged() {
	kfdp_lg_out=$("$@" 2>&1)
	kfdp_lg_rc=$?
	kfdp_log_text "$1" "$kfdp_lg_out"
	return "$kfdp_lg_rc"
}

# Reads "number start size type" for each partition line of an sfdisk dump.
kfdp_dump_parts() {
	sed -n 's/^[^ ]*[^0-9 ]\([0-9][0-9]*\) *: *start= *\([0-9][0-9]*\), *size= *\([0-9][0-9]*\), *type=\([0-9A-Za-z][0-9A-Za-z]*\).*/\1 \2 \3 \4/p'
}

# Estimated minimum size of the file system in blocks.
kfdp_min_blocks() {
	kfdp_mb=$(resize2fs -P "$1" 2>/dev/null | sed -n 's/^Estimated minimum size of the filesystem: *\([0-9][0-9]*\).*/\1/p')
	kfdp_is_number "$kfdp_mb" && printf '%s\n' "$kfdp_mb"
}

# Returns 0 when a file system of $2 sectors leaves the required room above
# the minimum size of the file system on $1, 1 when it does not, and 2 when
# no estimate is possible (for example a journal that needs recovery).
kfdp_has_room() {
	kfdp_hr_min=$(kfdp_min_blocks "$1") || return 2
	kfdp_hr_target=$(($2 * 512 / kfdp_bs))
	kfdp_hr_room=$((KFDP_MIN_ROOM_MIB * 1048576 / kfdp_bs))
	kfdp_info "minimum $kfdp_hr_min blocks, target $kfdp_hr_target blocks, required room $kfdp_hr_room blocks"
	[ $((kfdp_hr_target - kfdp_hr_min)) -ge "$kfdp_hr_room" ]
}

# Refuses unless the room check passes; $3 names the moment in the log.
kfdp_require_room() {
	kfdp_rr_rc=0
	kfdp_has_room "$1" "$2" || kfdp_rr_rc=$?
	case $kfdp_rr_rc in
	0) return 0 ;;
	2) kfdp_refuse "cannot estimate the minimum file system size $3" ;;
	*) kfdp_refuse "less than $KFDP_MIN_ROOM_MIB MiB of room above the minimum file system size $3" ;;
	esac
	return 1
}

# Latest time stored in the file system's superblock, in seconds since 1970,
# plus a minute. Used only when the clock is unset, so that the forced check
# records a check time that is not older than the last mount (resize2fs
# refuses to shrink otherwise).
kfdp_fs_time_reference() {
	TZ=UTC dumpe2fs -h "$1" 2>/dev/null | awk '
	function epoch(mon, day, year, hms,   mo, yy, era, yoe, mp, doy, doe, t) {
		mo = (index("JanFebMarAprMayJunJulAugSepOctNovDec", mon) + 2) / 3
		yy = year - (mo <= 2)
		era = int(yy / 400)
		yoe = yy - era * 400
		mp = (mo + 9) % 12
		doy = int((153 * mp + 2) / 5) + day - 1
		doe = yoe * 365 + int(yoe / 4) - int(yoe / 100) + doy
		split(hms, t, ":")
		return (era * 146097 + doe - 719468) * 86400 + t[1] * 3600 + t[2] * 60 + t[3]
	}
	/^(Last mount time|Last write time|Last checked|Filesystem created):/ {
		for (i = 2; i <= NF; i++) if ($i ~ /^[0-9][0-9]:[0-9][0-9]:[0-9][0-9]$/) break
		if (i > NF || i < 4) next
		year = $NF
		if (year !~ /^[0-9][0-9][0-9][0-9]$/) next
		e = epoch($(i - 2), $(i - 1) + 0, year + 0, $i)
		if (e > best) best = e
	}
	END { if (best > 0) print best + 60 }'
}

# Forced check of an unmounted file system. Exit 0 and 1 (errors corrected)
# are accepted. With an unset clock the check time is taken from the file
# system itself.
kfdp_fsck() {
	kfdp_fk_now=$(date +%s 2>/dev/null)
	if kfdp_is_number "$kfdp_fk_now" && [ "$kfdp_fk_now" -ge "$KFDP_SANE_CLOCK" ]; then
		kfdp_logged e2fsck -f -p "$1"
	else
		kfdp_fk_ref=$(kfdp_fs_time_reference "$1")
		if kfdp_is_number "$kfdp_fk_ref"; then
			kfdp_info "clock is not set; using the file system's own time ($kfdp_fk_ref) for the check"
			(
				E2FSCK_TIME=$kfdp_fk_ref
				export E2FSCK_TIME
				kfdp_logged e2fsck -f -p "$1"
			)
		else
			kfdp_logged e2fsck -f -p "$1"
		fi
	fi
	kfdp_fk_rc=$?
	[ "$kfdp_fk_rc" -le 1 ] || {
		kfdp_fail "e2fsck exited with $kfdp_fk_rc; partition table and file system size left as they were"
		return 1
	}
}

# Waits until the kernel reports the new layout. Prints nothing; returns 0
# when partition 2 has the new size and partition 3 the expected geometry.
kfdp_kernel_agrees() {
	kfdp_ka_i=0
	while :; do
		if [ "$(cat "/sys/class/block/$kfdp_part/size" 2>/dev/null)" = "$kfdp_new_p2_size" ] &&
			[ "$(cat "/sys/class/block/$kfdp_p3/start" 2>/dev/null)" = "$kfdp_start3" ] &&
			[ "$(cat "/sys/class/block/$kfdp_p3/size" 2>/dev/null)" = "$kfdp_size3" ]; then
			return 0
		fi
		[ "$kfdp_ka_i" -lt "$KFDP_WAIT" ] || return 1
		sleep 1
		kfdp_ka_i=$((kfdp_ka_i + 1))
	done
}

# Validates the system disk and computes the new layout. Sets the kfdp_*
# variables used by kfdp_write_layout. Writes nothing.
kfdp_plan() {
	kfdp_root=$1
	kfdp_mib=$2
	kfdp_part=${kfdp_root##*/}

	[ -d "/sys/class/block/$kfdp_part" ] || { kfdp_refuse "$kfdp_part is not known to the kernel"; return 1; }
	kfdp_partno=$(cat "/sys/class/block/$kfdp_part/partition" 2>/dev/null)
	[ "$kfdp_partno" = 2 ] || { kfdp_refuse "the system is on partition ${kfdp_partno:-none}, expected 2"; return 1; }
	if grep -q "^$KFDP_DEVDIR/$kfdp_part " /proc/mounts 2>/dev/null; then
		kfdp_refuse "$kfdp_part is mounted"
		return 1
	fi

	kfdp_link=$(readlink -f "/sys/class/block/$kfdp_part")
	kfdp_disk=${kfdp_link%/*}
	kfdp_disk=${kfdp_disk##*/}
	kfdp_diskdev=$KFDP_DEVDIR/$kfdp_disk
	case $kfdp_disk in
	*[0-9]) kfdp_p3=${kfdp_disk}p3 ;;
	*) kfdp_p3=${kfdp_disk}3 ;;
	esac

	[ "$(cat "/sys/class/block/$kfdp_disk/queue/logical_block_size" 2>/dev/null)" = 512 ] ||
		{ kfdp_refuse "logical sector size is not 512"; return 1; }
	kfdp_total=$(cat "/sys/class/block/$kfdp_disk/size" 2>/dev/null)
	kfdp_is_number "$kfdp_total" || { kfdp_refuse "cannot read the size of $kfdp_disk"; return 1; }
	[ -e "/sys/class/block/$kfdp_p3" ] && { kfdp_refuse "partition 3 already exists"; return 1; }
	kfdp_ensure_node "$kfdp_disk" || { kfdp_refuse "no device node for $kfdp_disk"; return 1; }

	kfdp_dump=$(sfdisk -d "$kfdp_diskdev" 2>/dev/null) || { kfdp_refuse "cannot read the partition table of $kfdp_disk"; return 1; }
	kfdp_label=$(printf '%s\n' "$kfdp_dump" | sed -n 's/^label: *//p')
	[ "$kfdp_label" = dos ] || { kfdp_refuse "partition table type is '$kfdp_label', expected dos"; return 1; }
	kfdp_ss=$(printf '%s\n' "$kfdp_dump" | sed -n 's/^sector-size: *//p')
	[ -z "$kfdp_ss" ] || [ "$kfdp_ss" = 512 ] || { kfdp_refuse "table sector size is $kfdp_ss, expected 512"; return 1; }

	kfdp_nlines=$(printf '%s\n' "$kfdp_dump" | grep -c ': *start=')
	kfdp_parts=$(printf '%s\n' "$kfdp_dump" | kfdp_dump_parts)
	kfdp_nparts=$(printf '%s\n' "$kfdp_parts" | grep -c .)
	if [ "$kfdp_nlines" != 2 ] || [ "$kfdp_nparts" != 2 ]; then
		kfdp_refuse "expected exactly two partitions, the table has $kfdp_nlines"
		return 1
	fi
	# shellcheck disable=SC2046
	set -- $(printf '%s\n' "$kfdp_parts" | sed -n 's/^1 //p')
	kfdp_p1_start=${1:-}
	kfdp_p1_size=${2:-}
	# shellcheck disable=SC2046
	set -- $(printf '%s\n' "$kfdp_parts" | sed -n 's/^2 //p')
	kfdp_p2_start=${1:-}
	kfdp_p2_size=${2:-}
	for kfdp_v in "$kfdp_p1_start" "$kfdp_p1_size" "$kfdp_p2_start" "$kfdp_p2_size"; do
		kfdp_is_number "$kfdp_v" || { kfdp_refuse "the table does not hold partitions 1 and 2"; return 1; }
	done
	[ $((kfdp_p1_start + kfdp_p1_size)) -le "$kfdp_p2_start" ] ||
		{ kfdp_refuse "partition 1 does not lie before partition 2"; return 1; }
	if [ "$(cat "/sys/class/block/$kfdp_part/start" 2>/dev/null)" != "$kfdp_p2_start" ] ||
		[ "$(cat "/sys/class/block/$kfdp_part/size" 2>/dev/null)" != "$kfdp_p2_size" ]; then
		kfdp_refuse "the kernel's view of $kfdp_part differs from the table on disk"
		return 1
	fi

	kfdp_want=$((kfdp_mib * KFDP_ALIGN))
	[ "$kfdp_total" -gt "$kfdp_want" ] || { kfdp_refuse "the card is not larger than ${kfdp_mib} MiB"; return 1; }
	kfdp_start3=$(((kfdp_total - kfdp_want) / KFDP_ALIGN * KFDP_ALIGN))
	kfdp_size3=$((kfdp_total - kfdp_start3))
	[ "$kfdp_start3" -gt "$kfdp_p2_start" ] || { kfdp_refuse "no room for ${kfdp_mib} MiB after partition 2 starts"; return 1; }
	[ $((kfdp_p2_start + kfdp_p2_size)) -le "$kfdp_total" ] || { kfdp_refuse "partition 2 ends beyond the disk"; return 1; }
	if [ $((kfdp_p2_start + kfdp_p2_size)) -le "$kfdp_start3" ]; then
		kfdp_shrink=0
		kfdp_new_p2_size=$kfdp_p2_size
	else
		kfdp_shrink=1
		kfdp_new_p2_size=$((kfdp_start3 - kfdp_p2_start))
	fi

	kfdp_sb=$(dumpe2fs -h "$kfdp_root" 2>/dev/null) || { kfdp_refuse "$kfdp_part holds no ext2/3/4 file system"; return 1; }
	case $(printf '%s\n' "$kfdp_sb" | sed -n 's/^Filesystem features: *//p') in
	*extent*) ;;
	*) kfdp_refuse "the file system on $kfdp_part is not ext4"; return 1 ;;
	esac
	kfdp_bs=$(printf '%s\n' "$kfdp_sb" | sed -n 's/^Block size: *//p')
	kfdp_is_number "$kfdp_bs" || { kfdp_refuse "cannot read the file system block size"; return 1; }
	kfdp_target=$((kfdp_new_p2_size - KFDP_FS_MARGIN))
	return 0
}

# Writes the new table in one sfdisk run: partition 2 resized, partition 3
# added. The label id and the other entries come from the existing dump.
# The first 440 bytes (boot code) are restored if sfdisk clears them.
kfdp_write_layout() {
	kfdp_p3line="$KFDP_DEVDIR/$kfdp_p3 : start=$kfdp_start3, size=$kfdp_size3, type=83"
	kfdp_newdump=$(printf '%s\n' "$kfdp_dump" | awk -v newsize="$kfdp_new_p2_size" -v p3="$kfdp_p3line" '
	/: *start=/ {
		num = $1
		sub(/^.*[^0-9]/, "", num)
		if (num == 2) sub(/size= *[0-9]+/, "size=" newsize)
	}
	{ print }
	END { print p3 }')
	printf '%s\n' "$kfdp_newdump" | sfdisk --no-act --wipe never --wipe-partitions never "$kfdp_diskdev" >/dev/null 2>&1 ||
		{ kfdp_fail "sfdisk rejects the new table; the table is unchanged"; return 1; }
	kfdp_boot=$KFDP_TMP/kinetofun-bootcode.$$
	dd if="$kfdp_diskdev" of="$kfdp_boot" bs=440 count=1 2>/dev/null ||
		{ kfdp_fail "cannot read the boot code area; the table is unchanged"; return 1; }
	if ! kfdp_sf_out=$(printf '%s\n' "$kfdp_newdump" | sfdisk --wipe never --wipe-partitions never "$kfdp_diskdev" 2>&1); then
		kfdp_log_text sfdisk "$kfdp_sf_out"
		rm -f "$kfdp_boot"
		kfdp_fail "sfdisk failed to write the new table"
		return 1
	fi
	dd if="$kfdp_diskdev" of="$kfdp_boot.after" bs=440 count=1 2>/dev/null
	if ! cmp -s "$kfdp_boot" "$kfdp_boot.after"; then
		kfdp_info "restoring the boot code area"
		dd if="$kfdp_boot" of="$kfdp_diskdev" bs=440 count=1 conv=notrunc 2>/dev/null
	fi
	rm -f "$kfdp_boot" "$kfdp_boot.after"
	return 0
}

# Zeroes the first MiB of the future partition 3 through the disk device, so
# that the data service finds no file system signature there. Runs before the
# table names partition 3, so no cached copy of that partition can exist.
kfdp_zero_head() {
	dd if=/dev/zero of="$kfdp_diskdev" bs=512 seek="$kfdp_start3" count="$KFDP_ALIGN" conv=notrunc,fsync 2>/dev/null ||
		return 1
	sync
	blockdev --flushbufs "$kfdp_diskdev" 2>/dev/null
	return 0
}

# Does the work for the root device $1 and the size $2 (MiB).
kfdp_apply() {
	kfdp_plan "$1" "$2" || return 1
	kfdp_info "disk $kfdp_disk: $kfdp_total sectors; partition 2 at $kfdp_p2_start, $kfdp_p2_size sectors; partition 3 at $kfdp_start3, $kfdp_size3 sectors"

	if [ "$kfdp_shrink" = 1 ]; then
		# Read-only estimate first, so a refusal leaves every byte untouched.
		kfdp_require_room "$kfdp_root" "$kfdp_target" "before the check" || return 1
		kfdp_fsck "$kfdp_root" || return 1
		kfdp_require_room "$kfdp_root" "$kfdp_target" "after the check" || return 1
		kfdp_logged resize2fs "$kfdp_root" "${kfdp_target}s" ||
			{ kfdp_fail "resize2fs failed or refused; the partition table is unchanged"; return 1; }
	fi

	# Cleared before the table write, so that a power cut or a kernel that misses
	# the new table cannot leave old data at the start of partition 3: once the
	# table names it, this step never runs again. The span lies past the end of
	# partition 2 and of the shrunk file system.
	kfdp_zero_head || { kfdp_fail "cannot clear the start of the data partition; the partition table is unchanged"; return 1; }
	kfdp_write_layout || return 1

	if ! kfdp_kernel_agrees; then
		kfdp_fail "the kernel still shows the old layout; partition 3 is on the card and clear, the file system stays slightly smaller than partition 2 (harmless), and this step does not run again"
		return 1
	fi
	if [ "$kfdp_shrink" = 1 ]; then
		# The re-read may have given partition 2 a new device number.
		kfdp_ensure_node "$kfdp_part" || kfdp_warn "no current device node for $kfdp_part"
		kfdp_logged resize2fs "$kfdp_root" || kfdp_warn "the file system was not grown to fill partition 2; it stays slightly smaller, which is harmless"
		if kfdp_ck_out=$(e2fsck -f -n "$kfdp_root" 2>&1); then
			kfdp_info "final check: $(printf '%s\n' "$kfdp_ck_out" | tail -n 1)"
		else
			kfdp_log_text e2fsck "$kfdp_ck_out"
			kfdp_warn "the final read-only check reports problems; the check at the next mount repairs them"
		fi
	fi
	kfdp_info "created partition 3 at sector $kfdp_start3 ($kfdp_size3 sectors)"
	return 0
}

# Entry point: $1 is the root= value. Always returns 0.
kfdp_main() {
	kfdp_m_mib=$(kfdp_cmdline_value 'kinetofun\.datapart')
	if [ -z "$kfdp_m_mib" ]; then
		kfdp_info "not armed"
		return 0
	fi
	if ! kfdp_is_number "$kfdp_m_mib" || [ "$kfdp_m_mib" -le 0 ]; then
		kfdp_info "nothing changed: invalid kinetofun.datapart value '$kfdp_m_mib'"
		return 0
	fi
	if kfdp_first_boot_resize; then
		kfdp_info "nothing changed: the first-boot resize runs in this boot; staying armed"
		return 0
	fi
	if command -v kfdp_settle >/dev/null 2>&1; then
		kfdp_settle
	fi
	kfdp_m_spec=${1:-}
	[ -n "$kfdp_m_spec" ] || kfdp_m_spec=$(kfdp_cmdline_value root)
	kfdp_find_root "$kfdp_m_spec" || {
		kfdp_info "nothing changed: root device '$kfdp_m_spec' not found"
		return 0
	}
	LC_ALL=C
	export LC_ALL
	kfdp_apply "$kfdp_root_dev" "$kfdp_m_mib" || true
	return 0
}
