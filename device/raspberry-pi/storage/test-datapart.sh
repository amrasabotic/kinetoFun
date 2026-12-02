#!/bin/bash
# Tests for datapart.sh on loop-mounted disk images.
# Run as root in a privileged container with e2fsprogs, util-linux, fdisk,
# dosfstools and busybox installed, with this folder mounted read-only:
#   docker run --rm --privileged -v "<storage folder>:/kit:ro" <image> bash /kit/test-datapart.sh
# Each case prints one PASS, FAIL or SKIP line; the exit status is non-zero
# when any case failed.

# pass, fail and skip always return 0, so "A && pass || fail" cannot run both.
# shellcheck disable=SC2015
export LC_ALL=C
KIT=${KIT:-$(cd "$(dirname "$0")" && pwd)}
BUSYBOX=$(command -v busybox)
W=$(mktemp -d /tmp/kfdp.XXXXXX)
BB=$W/bb
mkdir -p "$BB" "$W/tmp" "$W/src"
"$BUSYBOX" --install -s "$BB"
# The initramfs finds the real tools in /usr/sbin and /sbin and everything
# else among the busybox applets; nothing from /usr/bin or /bin is available.
TOOLPATH=/usr/sbin:/sbin:$BB

IMG_MIB=1536
SECTORS=$((IMG_MIB * 2048))
P1START=2048
P1SIZE=65536
P2START=67584
MIB=256

FAILS=0
PASSES=0
SKIPS=0
LOOPS=()
LINKS=()

pass() { echo "PASS $1"; PASSES=$((PASSES + 1)); }
fail() { echo "FAIL $1${2:+ ($2)}"; FAILS=$((FAILS + 1)); }
skip() { echo "SKIP $1${2:+ ($2)}"; SKIPS=$((SKIPS + 1)); }
check() { # check <name> <command...>
	local name=$1
	shift
	if "$@"; then pass "$name"; else fail "$name"; fi
}

cleanup() {
	local l
	for l in "${LINKS[@]}"; do rm -f "$l"; done
	for l in "${LOOPS[@]}"; do losetup -d "$l" 2>/dev/null; done
	rm -rf "$W"
}
trap cleanup EXIT

cat >"$W/runner.sh" <<EOF
# Like the initramfs logger, this also writes to standard output, so any
# function whose output is captured must not log.
kfdp_say() { printf '%s: %s\n' "\$1" "\$2" >>"\$KFDP_TESTLOG"; printf '%s: %s\n' "\$1" "\$2"; }
. "$KIT/datapart.sh"
kfdp_main "\${1-}"
echo "main-rc=\$?" >>"\$KFDP_TESTLOG"
EOF

sha() { sha256sum <"$1" | cut -d' ' -f1; }

# Fields of one partition from an sfdisk dump: start, size or type.
pfield() { # pfield <dump> <number> <start|size|type>
	local f
	case $3 in start) f=2 ;; size) f=3 ;; type) f=4 ;; esac
	printf '%s\n' "$1" | sed -n 's/^[^ ]*[^0-9 ]\([0-9][0-9]*\) *: *start= *\([0-9][0-9]*\), *size= *\([0-9][0-9]*\), *type=\([0-9A-Za-z][0-9A-Za-z]*\).*/\1 \2 \3 \4/p' |
		awk -v n="$2" -v f="$f" '$1 == n { print $f }'
}

# Highest physical block used by a file in the file system at an offset.
maxphys() { # maxphys <path> <image> <offset bytes>
	debugfs -R "stat $1" "$2?offset=$3" 2>/dev/null | awk '
		/^EXTENTS:/ { f = 1; next }
		f { n = split($0, a, ","); for (i = 1; i <= n; i++) { s = a[i]; sub(/^ *\([0-9-]*\):/, "", s); m = split(s, b, "-"); e = b[m] + 0; if (e > mx) mx = e } }
		END { print mx + 0 }'
}

# File system size in blocks (debugfs understands the image offset).
fsblocks() { # fsblocks <image> <offset bytes>
	debugfs -R stats "$1?offset=$2" 2>/dev/null | sed -n 's/^Block count: *//p'
}

# Read-only forced check; clean means exit 0 and the summary line.
fsck_clean() { # fsck_clean <image> <offset bytes>
	e2fsck -f -n "$1?offset=$2" >"$W/fsck.out" 2>&1 && grep -q '/[0-9]* files .*/[0-9]* blocks$' "$W/fsck.out"
}

# Creates the data files once.
make_sources() {
	local i
	for i in 1 2 3 4; do
		head -c 10485760 /dev/urandom >"$W/src/f$i"
	done
	: >"$W/src/empty"
}

# Builds a disk image. Kinds:
#   normal  FAT + ext4 to the end, data in the last 256 MiB of the card
#   early   ext4 ends 300 MiB before the end of the card
#   full    like normal, but a 1.1 GiB file stays: too little room to shrink
#   gpt     GPT table
#   three   a third partition already exists
#   vfat    partition 2 is FAT
make_image() { # make_image <name> <kind> <label-id hex without 0x>
	local name=$1 kind=$2 id=$3 p2size p3line=
	IMG=$W/$name.img
	rm -f "$IMG"
	truncate -s "${IMG_MIB}M" "$IMG"
	p2size=$((SECTORS - P2START))
	[ "$kind" = early ] && p2size=$(((IMG_MIB - 300) * 2048 - P2START))
	[ "$kind" = three ] && { p2size=$((p2size - 4096)); p3line="${IMG##*/}3 : start=$((P2START + p2size)), size=4096, type=83"; }
	if [ "$kind" = gpt ]; then
		sfdisk -q "$IMG" >/dev/null 2>&1 <<EOF
label: gpt
unit: sectors

${IMG##*/}1 : start=$P1START, size=$P1SIZE, type=C12A7328-F81F-11D2-BA4B-00A0C93EC93B
${IMG##*/}2 : start=$P2START, size=$((SECTORS - P2START - 2048)), type=0FC63DAF-8483-4772-8E79-3D69D8477DE4
EOF
	else
		sfdisk -q "$IMG" >/dev/null 2>&1 <<EOF
label: dos
label-id: 0x$id
unit: sectors

${IMG##*/}1 : start=$P1START, size=$P1SIZE, type=c
${IMG##*/}2 : start=$P2START, size=$p2size, type=83
$p3line
EOF
	fi
	head -c 440 /dev/urandom | dd of="$IMG" bs=440 count=1 conv=notrunc 2>/dev/null
	mkfs.vfat -n BOOT --offset "$P1START" "$IMG" $((P1SIZE / 2)) >/dev/null 2>&1
	P2OFF=$((P2START * 512))
	if [ "$kind" = vfat ]; then
		mkfs.vfat -n NOTEXT --offset "$P2START" "$IMG" $((p2size / 2)) >/dev/null 2>&1
		return
	fi
	[ "$kind" = gpt ] && p2size=$((SECTORS - P2START - 2048))
	mke2fs -q -F -t ext4 -L rootfs -b 4096 -E "offset=$P2OFF" "$IMG" $((p2size / 8)) >/dev/null 2>&1
	local filler cmds=$W/debugfs.cmds i
	{
		echo "mkdir /d"
		case $kind in
		full)
			echo "write $W/src/empty /d/big"
			echo "fallocate /d/big 0 $((1100 * 256 - 1))"
			;;
		early) ;;
		*)
			# A filler from the start of the file system pushes the data
			# files towards the end; it is removed afterwards.
			filler=$(((IMG_MIB - MIB - 33 + 13) * 256))
			echo "write $W/src/empty /d/filler"
			echo "fallocate /d/filler 0 $((filler - 1))"
			;;
		esac
		for i in 1 2 3 4; do echo "write $W/src/f$i /d/f$i"; done
		case $kind in
		full | early) ;;
		*) echo "rm /d/filler" ;;
		esac
	} >"$cmds"
	debugfs -w -f "$cmds" "$IMG?offset=$P2OFF" >/dev/null 2>&1
	e2fsck -f -y "$IMG?offset=$P2OFF" >/dev/null 2>&1
	# A used system: the last mount is newer than the last check, which
	# makes resize2fs insist on a fresh check.
	debugfs -w -R "ssv mtime 20260901000000" "$IMG?offset=$P2OFF" >/dev/null 2>&1
	debugfs -w -R "ssv lastcheck 20260101000000" "$IMG?offset=$P2OFF" >/dev/null 2>&1
}

attach() { # sets LO and the by-partuuid link for label id $1
	local i=0
	LO=$(losetup -fP --show "$IMG")
	LOOPS+=("$LO")
	LONAME=${LO##*/}
	while [ ! -d "/sys/class/block/${LONAME}p2" ] && [ $i -lt 50 ]; do sleep 0.1; i=$((i + 1)); done
	mkdir -p /dev/disk/by-partuuid
	LINK=/dev/disk/by-partuuid/$1-02
	ln -sf "../../${LONAME}p2" "$LINK"
	LINKS+=("$LINK")
}

detach() {
	rm -f "$LINK" "${LO}p1" "${LO}p2" "${LO}p3"
	losetup -d "$LO" 2>/dev/null
	LOOPS=("${LOOPS[@]/$LO/}")
}

# run_dp <extra cmdline words> <root spec> [env assignments...]
run_dp() {
	local extra=$1 spec=$2
	shift 2
	: >"$W/log"
	printf '%s' "console=tty1 root=PARTUUID=$ID-02 rootfstype=ext4 rootwait quiet ds=nocloud;i=x $extra" >"$W/cmdline"
	env -i PATH="$TOOLPATH" LC_ALL=C KFDP_CMDLINE="$W/cmdline" KFDP_WAIT=1 KFDP_ROOT_WAIT=2 \
		KFDP_TMP="$W/tmp" KFDP_TESTLOG="$W/log" "$@" "$BUSYBOX" sh "$W/runner.sh" "$spec" >"$W/runner.out" 2>&1
	RC=$?
}

logged() { grep -q -- "$1" "$W/log"; }

# Builds, attaches, records the starting state.
setup_case() { # setup_case <name> <kind> <id>
	ID=$3
	make_image "$1" "$2" "$ID"
	attach "$ID"
	H0=$(sha "$IMG")
}

# After a refusal: same bytes, exit 0, a reason was logged.
expect_untouched() { # expect_untouched <name> <reason fragment>
	local h
	h=$(sha "$IMG")
	if [ "$h" = "$H0" ] && [ "$RC" = 0 ] && logged "$2"; then
		pass "$1"
	else
		fail "$1" "rc=$RC same=$([ "$h" = "$H0" ] && echo yes || echo no); log: $(tr '\n' '|' <"$W/log")"
	fi
}

make_sources

echo "== tools: $(sfdisk --version), $(e2fsck -V 2>&1 | head -n 1), $("$BUSYBOX" 2>&1 | head -n 1)"

# ---------------------------------------------------------------- shrink
shrink_case() { # shrink_case <name> <id> <node mode: absent|present> [env...]
	local name=$1 id=$2 nodes=$3 dump_before dump_after exp_start3 exp_size3 p2s z
	shift 3
	setup_case "$name" normal "$id"
	dump_before=$(sfdisk -d "$IMG" 2>/dev/null)
	p2s=$(pfield "$dump_before" 2 start)
	exp_start3=$(((SECTORS - MIB * 2048) / 2048 * 2048))
	exp_size3=$((SECTORS - exp_start3))
	local used=0 i
	for i in 1 2 3 4; do
		[ $(($(maxphys "/d/f$i" "$IMG" "$P2OFF") * 4096 + P2OFF)) -ge $((SECTORS * 512 - MIB * 1048576)) ] && used=$((used + 1))
	done
	if [ "$used" -ge 1 ]; then
		pass "$name: $used of 4 files sit in the last $MIB MiB before the run"
	else
		fail "$name: precondition, no file in the last $MIB MiB"
	fi
	local p1_before
	p1_before=$(dd if="$IMG" bs=512 skip=$P1START count=$P1SIZE 2>/dev/null | sha256sum)
	if [ "$nodes" = absent ]; then
		rm -f "${LO}p1" "${LO}p2" "${LO}p3"
	else
		local n mm
		for n in p1 p2; do
			[ -b "${LO}$n" ] || { mm=$(cat "/sys/class/block/${LONAME}$n/dev"); mknod "${LO}$n" b "${mm%%:*}" "${mm##*:}"; }
		done
		rm -f "${LO}p3"
	fi
	run_dp "kinetofun.datapart=$MIB" "" "$@"
	logged "created partition 3" && pass "$name: logged success" || fail "$name: no success line" "$(tr '\n' '|' <"$W/log")"
	[ "$RC" = 0 ] && grep -q 'main-rc=0' "$W/log" && pass "$name: exit 0" || fail "$name: exit status" "$RC"
	if [ "$nodes" = absent ]; then
		logged "created missing device node ${LONAME}p2" &&
			pass "$name: missing system partition node created with mknod" || fail "$name: mknod fallback not used" "$(tr '\n' '|' <"$W/log")"
		logged "created missing device node ${LONAME}p3" && echo "INFO $name: node of partition 3 was also created with mknod" ||
			echo "INFO $name: node of partition 3 appeared without mknod (the container's /dev follows the kernel)"
	fi
	detach
	dump_after=$(sfdisk -d "$IMG" 2>/dev/null)
	[ "$(pfield "$dump_after" 3 start)" = "$exp_start3" ] && [ "$(pfield "$dump_after" 3 size)" = "$exp_size3" ] &&
		[ "$(pfield "$dump_after" 3 type)" = 83 ] &&
		pass "$name: partition 3 starts at $exp_start3, runs to the last sector, type 83" ||
		fail "$name: partition 3" "$(printf '%s' "$dump_after" | tr '\n' '|')"
	[ $((exp_start3 % 2048)) = 0 ] && pass "$name: partition 3 starts on a 1 MiB boundary" || fail "$name: alignment"
	[ "$(pfield "$dump_after" 2 start)" = "$p2s" ] && [ "$(pfield "$dump_after" 2 size)" = $((exp_start3 - p2s)) ] &&
		pass "$name: partition 2 keeps its start and ends at the start of partition 3" || fail "$name: partition 2"
	[ "$(pfield "$dump_before" 1 start)" = "$(pfield "$dump_after" 1 start)" ] && [ "$(pfield "$dump_before" 1 size)" = "$(pfield "$dump_after" 1 size)" ] &&
		[ "$(pfield "$dump_before" 1 type)" = "$(pfield "$dump_after" 1 type)" ] && pass "$name: partition 1 unchanged" || fail "$name: partition 1"
	[ "$(printf '%s\n' "$dump_before" | sed -n 's/^label-id: //p')" = "$(printf '%s\n' "$dump_after" | sed -n 's/^label-id: //p')" ] &&
		pass "$name: label id unchanged" || fail "$name: label id"
	[ "$(printf '%s\n' "$dump_after" | grep -c ': *start=')" = 3 ] && pass "$name: exactly three partitions" || fail "$name: partition count"
	[ "$(dd if="$IMG" bs=512 skip=$P1START count=$P1SIZE 2>/dev/null | sha256sum)" = "$p1_before" ] &&
		pass "$name: partition 1 contents unchanged" || fail "$name: partition 1 contents"
	z=$(dd if="$IMG" bs=512 skip="$exp_start3" count=2048 2>/dev/null | tr -d '\0' | wc -c)
	[ "$z" = 0 ] && pass "$name: first MiB of partition 3 is zero" || fail "$name: first MiB not zero" "$z non-zero bytes"
	local blk
	blk=$(blkid -p -O $((exp_start3 * 512)) "$IMG" 2>/dev/null)
	[ -z "$blk" ] && pass "$name: no signature at the start of partition 3" || fail "$name: signature found" "$blk"
	if fsck_clean "$IMG" "$P2OFF"; then pass "$name: e2fsck -fn clean"; else fail "$name: e2fsck -fn" "$(tail -n 3 "$W/fsck.out" | tr '\n' '|')"; fi
	local bc
	bc=$(fsblocks "$IMG" "$P2OFF")
	# resize2fs may stop short of the end when the last block group would be too
	# small to hold its own metadata; up to one group (32768 blocks) is allowed.
	[ -n "$bc" ] && [ $((bc * 8)) -le $((exp_start3 - p2s)) ] && [ $(((bc + 32768) * 8)) -gt $((exp_start3 - p2s)) ] &&
		pass "$name: file system fills partition 2 ($bc blocks)" ||
		fail "$name: file system size" "$bc blocks for $((exp_start3 - p2s)) sectors; log: $(tr '\n' '|' <"$W/log")"
	local ok=1
	for i in 1 2 3 4; do
		[ "$(debugfs -R "cat /d/f$i" "$IMG?offset=$P2OFF" 2>/dev/null | sha256sum | cut -d' ' -f1)" = "$(sha "$W/src/f$i")" ] || ok=0
	done
	[ $ok = 1 ] && pass "$name: all file checksums equal" || fail "$name: file checksum differs"
	ok=1
	for i in 1 2 3 4; do
		[ $(($(maxphys "/d/f$i" "$IMG" "$P2OFF") * 4096 + P2OFF)) -lt $((exp_start3 * 512)) ] || ok=0
	done
	[ $ok = 1 ] && pass "$name: every file now lies inside the smaller partition 2" || fail "$name: a file lies beyond partition 2"
	NEWIMG=$IMG
}

echo "== case: shrink, device nodes missing (mknod fallback), root given as PARTUUID from the command line"
shrink_case shrink-mknod 1000a001 absent
echo "== case: second run changes nothing"
IMG=$NEWIMG
ID=1000a001
attach "$ID"
H0=$(sha "$IMG")
run_dp "kinetofun.datapart=$MIB" ""
expect_untouched "second run" "partition 3 already exists"
detach
rm -f "$IMG"

echo "== case: shrink, device nodes present"
shrink_case shrink-nodes 1000a002 present
rm -f "$NEWIMG"

echo "== case: boot code area survives"
setup_case bootcode normal 1000a003
dd if="$IMG" bs=440 count=1 2>/dev/null >"$W/boot.before"
run_dp "kinetofun.datapart=$MIB" ""
detach
dd if="$IMG" bs=440 count=1 2>/dev/null >"$W/boot.after"
cmp -s "$W/boot.before" "$W/boot.after" && pass "boot code area (first 440 bytes) unchanged" || fail "boot code area changed"
if logged "restoring the boot code area"; then echo "INFO sfdisk cleared the boot code and it was restored"; else echo "INFO sfdisk kept the boot code"; fi
rm -f "$IMG"

echo "== case: boot code area restored when the partition tool clears it"
mkdir -p "$W/shim"
cat >"$W/shim/sfdisk" <<'EOF'
#!/bin/sh
/usr/sbin/sfdisk "$@"
rc=$?
case " $* " in
*" -d "* | *" --no-act "*) exit "$rc" ;;
esac
eval "disk=\${$#}"
dd if=/dev/zero of="$disk" bs=440 count=1 conv=notrunc 2>/dev/null
exit "$rc"
EOF
chmod +x "$W/shim/sfdisk"
setup_case shim normal 1000a011
dd if="$IMG" bs=440 count=1 2>/dev/null >"$W/boot.before"
run_dp "kinetofun.datapart=$MIB" "" PATH="$W/shim:$TOOLPATH"
detach
dd if="$IMG" bs=440 count=1 2>/dev/null >"$W/boot.after"
logged "restoring the boot code area" && cmp -s "$W/boot.before" "$W/boot.after" &&
	pass "boot code area restored after the tool cleared it" || fail "boot code area not restored" "$(tr '\n' '|' <"$W/log")"
rm -f "$IMG"

echo "== case: the kernel keeps the old table (not told about the change)"
cat >"$W/shim/sfdisk" <<'EOF'
#!/bin/sh
case " $* " in
*" -d "* | *" --no-act "*) exec /usr/sbin/sfdisk "$@" ;;
esac
exec /usr/sbin/sfdisk --no-tell-kernel "$@"
EOF
setup_case noreread normal 1000a012
run_dp "kinetofun.datapart=$MIB" "" PATH="$W/shim:$TOOLPATH"
detach
dump_after=$(sfdisk -d "$IMG" 2>/dev/null)
exp_start3=$(((SECTORS - MIB * 2048) / 2048 * 2048))
if logged "the kernel still shows the old layout" && [ "$RC" = 0 ] && grep -q 'main-rc=0' "$W/log" &&
	[ "$(pfield "$dump_after" 3 start)" = "$exp_start3" ] && fsck_clean "$IMG" "$P2OFF" &&
	[ "$(fsblocks "$IMG" "$P2OFF")" = $(((exp_start3 - P2START - 32768) / 8)) ] &&
	[ "$(dd if="$IMG" bs=512 skip="$exp_start3" count=2048 2>/dev/null | tr -d '\0' | wc -c)" = 0 ] &&
	logged "this step does not run again"; then
	pass "kernel keeps the old table: exit 0, partition 3 cleared before the write, no grow, file system left 16 MiB smaller and clean"
else
	fail "kernel keeps the old table" "$(tr '\n' '|' <"$W/log")"
fi
ok=1
for i in 1 2 3 4; do
	[ "$(debugfs -R "cat /d/f$i" "$IMG?offset=$P2OFF" 2>/dev/null | sha256sum | cut -d' ' -f1)" = "$(sha "$W/src/f$i")" ] || ok=0
done
[ $ok = 1 ] && pass "kernel keeps the old table: all file checksums equal" || fail "kernel keeps the old table: file checksum differs"
rm -f "$IMG"

echo "== case: a missing device node is recreated from sysfs"
setup_case node normal 1000a010
rm -f "${LO}p1"
env -i PATH="$TOOLPATH" KFDP_WAIT=1 "$BUSYBOX" sh -c ". '$KIT/datapart.sh'; kfdp_ensure_node ${LONAME}p1" >"$W/node.out" 2>&1
[ -b "${LO}p1" ] && grep -q "created missing device node ${LONAME}p1" "$W/node.out" &&
	pass "kfdp_ensure_node recreates ${LONAME}p1 with mknod" || fail "kfdp_ensure_node" "$(cat "$W/node.out")"
[ "$(sha "$IMG")" = "$H0" ] && pass "node recreation leaves the image untouched" || fail "node recreation changed the image"
rm -f "${LO}p1"
mknod "${LO}p1" b 7 250
env -i PATH="$TOOLPATH" KFDP_WAIT=1 "$BUSYBOX" sh -c ". '$KIT/datapart.sh'; kfdp_ensure_node ${LONAME}p1" >"$W/node.out" 2>&1
want=$(cat "/sys/class/block/${LONAME}p1/dev")
have=$(stat -c '%t:%T' "${LO}p1")
[ "$((0x${have%%:*})):$((0x${have##*:}))" = "$want" ] &&
	pass "a node with the wrong device number is replaced" || fail "stale node kept" "want $want have $have"
detach
rm -f "$IMG"

echo "== case: not armed"
setup_case notarmed normal 1000a004
run_dp "" ""
expect_untouched "not armed" "not armed"
run_dp "kinetofun.datapart=0" ""
expect_untouched "armed with size 0" "invalid kinetofun.datapart"
run_dp "kinetofun.datapart=abc" ""
expect_untouched "armed with a non-number" "invalid kinetofun.datapart"
detach
rm -f "$IMG"

echo "== case: first-boot resize in the command line"
setup_case resize normal 1000a005
run_dp "resize kinetofun.datapart=$MIB" ""
expect_untouched "' resize' on the command line" "staying armed"
detach
rm -f "$IMG"

echo "== case: GPT table"
setup_case gpt gpt 1000a006
run_dp "kinetofun.datapart=$MIB" "/dev/${LONAME}p2"
expect_untouched "GPT table" "expected dos"
detach
rm -f "$IMG"

echo "== case: partition 3 already present"
setup_case three three 1000a007
run_dp "kinetofun.datapart=$MIB" ""
expect_untouched "third partition present" "partition 3 already exists"
detach
rm -f "$IMG"

echo "== case: too little free space"
setup_case full full 1000a008
run_dp "kinetofun.datapart=$MIB" ""
expect_untouched "too little room" "of room above the minimum"
detach
rm -f "$IMG"

echo "== case: system partition is not ext4"
setup_case vfat vfat 1000a009
run_dp "kinetofun.datapart=$MIB" ""
expect_untouched "partition 2 is not a Linux file system" "holds no ext2/3/4 file system"
detach
rm -f "$IMG"

echo "== case: card smaller than the requested size"
setup_case toobig normal 1000a00a
run_dp "kinetofun.datapart=4096" ""
expect_untouched "request larger than the card" "not larger than"
detach
rm -f "$IMG"

echo "== case: unknown root device"
setup_case noroot normal 1000a00b
run_dp "kinetofun.datapart=$MIB" "/dev/doesnotexist9p2"
expect_untouched "root device that does not exist" "not found"
detach
rm -f "$IMG"

echo "== case: space already free (partition 2 ends early)"
setup_case early early 1000a00c
dump_before=$(sfdisk -d "$IMG" 2>/dev/null)
fs_before=$(fsblocks "$IMG" "$P2OFF")
rm -f "${LO}p3"
run_dp "kinetofun.datapart=$MIB" ""
detach
dump_after=$(sfdisk -d "$IMG" 2>/dev/null)
exp_start3=$(((SECTORS - MIB * 2048) / 2048 * 2048))
[ "$(pfield "$dump_after" 3 start)" = "$exp_start3" ] && [ "$(pfield "$dump_after" 3 size)" = $((SECTORS - exp_start3)) ] && [ "$(pfield "$dump_after" 3 type)" = 83 ] &&
	pass "early: partition 3 added at $exp_start3" || fail "early: partition 3" "$(tr '\n' '|' <"$W/log")"
[ "$(pfield "$dump_after" 2 size)" = "$(pfield "$dump_before" 2 size)" ] && [ "$(pfield "$dump_after" 2 start)" = "$(pfield "$dump_before" 2 start)" ] &&
	pass "early: partition 2 not resized" || fail "early: partition 2 changed"
[ -n "$fs_before" ] && [ "$(fsblocks "$IMG" "$P2OFF")" = "$fs_before" ] && pass "early: file system size unchanged" || fail "early: file system size changed"
z=$(dd if="$IMG" bs=512 skip="$exp_start3" count=2048 2>/dev/null | tr -d '\0' | wc -c)
[ "$z" = 0 ] && pass "early: first MiB of partition 3 is zero" || fail "early: first MiB not zero"
if fsck_clean "$IMG" "$P2OFF"; then pass "early: e2fsck -fn clean"; else fail "early: e2fsck -fn"; fi
ok=1
for i in 1 2 3 4; do
	[ "$(debugfs -R "cat /d/f$i" "$IMG?offset=$P2OFF" 2>/dev/null | sha256sum | cut -d' ' -f1)" = "$(sha "$W/src/f$i")" ] || ok=0
done
[ $ok = 1 ] && pass "early: all file checksums equal" || fail "early: file checksum differs"
rm -f "$IMG"

# ------------------------------------------------------------- the clock
echo "== cases: clock not set / behind the last mount"
FAKELIB=
if apt-get update -qq >/dev/null 2>&1 && apt-get install -y -qq faketime >/dev/null 2>&1; then
	FAKELIB=$(dpkg -L libfaketime 2>/dev/null | grep 'libfaketime.so.1$' | head -n 1)
fi
if [ -z "$FAKELIB" ] || [ ! -r "$FAKELIB" ]; then
	skip "clock cases" "libfaketime could not be installed in the container"
else
	now_check=$(env -i PATH="$TOOLPATH" LD_PRELOAD="$FAKELIB" FAKETIME_NO_CACHE=1 FAKETIME="@1970-01-01 00:01:00" "$BUSYBOX" date +%s)
	if [ "${now_check:-9999999999}" -ge 1262322000 ]; then
		skip "clock cases" "libfaketime did not change the time seen by busybox (got $now_check)"
	else
		# Why the clock matters: with the time unset, a forced check does not
		# record a check time and resize2fs then refuses.
		setup_case clockwhy normal 1000a00d
		if [ ! -b "${LO}p2" ]; then
			mm=$(cat "/sys/class/block/${LONAME}p2/dev")
			mknod "${LO}p2" b "${mm%%:*}" "${mm##*:}"
		fi
		out=$(env -i PATH="$TOOLPATH" LD_PRELOAD="$FAKELIB" FAKETIME_NO_CACHE=1 FAKETIME="@1970-01-01 00:01:00" "$BUSYBOX" sh -c "e2fsck -f -p ${LO}p2; resize2fs ${LO}p2 1000M" 2>&1)
		if printf '%s' "$out" | grep -q "Please run 'e2fsck -f"; then
			pass "clock: with an unset clock and no override resize2fs refuses (the reason for the override)"
		else
			echo "INFO clock: resize2fs did not refuse with an unset clock: $(printf '%s' "$out" | tr '\n' '|')"
		fi
		detach
		rm -f "$IMG"

		setup_case clockunset normal 1000a00e
		run_dp "kinetofun.datapart=$MIB" "" LD_PRELOAD="$FAKELIB" FAKETIME_NO_CACHE=1 FAKETIME="@1970-01-01 00:01:00"
		detach
		dump_after=$(sfdisk -d "$IMG" 2>/dev/null)
		if logged "created partition 3" && logged "clock is not set" && [ "$(pfield "$dump_after" 3 type)" = 83 ] &&
			fsck_clean "$IMG" "$P2OFF"; then
			pass "clock unset (1970): shrink succeeds, file system clean"
		else
			fail "clock unset (1970)" "$(tr '\n' '|' <"$W/log")"
		fi
		rm -f "$IMG"

		setup_case clockbehind normal 1000a00f
		run_dp "kinetofun.datapart=$MIB" "" LD_PRELOAD="$FAKELIB" FAKETIME_NO_CACHE=1 FAKETIME="@2026-01-15 00:00:00"
		detach
		dump_after=$(sfdisk -d "$IMG" 2>/dev/null)
		if logged "created partition 3" && [ "$(pfield "$dump_after" 3 type)" = 83 ] &&
			fsck_clean "$IMG" "$P2OFF"; then
			pass "clock behind the last mount (set to January, mount in September): shrink succeeds, file system clean"
		else
			fail "clock behind the last mount" "$(tr '\n' '|' <"$W/log")"
		fi
		rm -f "$IMG"
	fi
fi

echo "== summary: $PASSES passed, $FAILS failed, $SKIPS skipped"
[ "$FAILS" = 0 ]
