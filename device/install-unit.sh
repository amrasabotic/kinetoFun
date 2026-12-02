#!/usr/bin/env bash
# Installs the Raspberry Pi kit on a unit from one commit, over SSH. The unit never needs the
# repository or a GitHub login, and nothing from the kit stays on its card: the bundle is unpacked
# in /dev/shm (memory) and removed once setup.sh has run.
#
#   bash device/install-unit.sh <user@host> <DEVICE_KEY> [setup.sh options]
#   bash device/install-unit.sh --build-only
#
# The kit is device/raspberry-pi at HEAD, or at KIT_REF when set; KIT_REF=$(git stash create)
# tries uncommitted changes to tracked files. Extra options for ssh and scp (for example
# -i <key> or -o <option>) go in KF_SSH_OPTS.
set -euo pipefail

KIT=device/raspberry-pi
USAGE="Usage: bash device/install-unit.sh <user@host> <DEVICE_KEY> [setup.sh options] | --build-only"
fail() { echo "install-unit: $*" >&2; exit 1; }

BUILD_ONLY=0
if [[ "${1:-}" == "--build-only" && $# -eq 1 ]]; then BUILD_ONLY=1
elif [[ $# -lt 2 || "$1" == -* ]]; then fail "$USAGE"; fi

REPO="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
if [[ -z "${KIT_REF:-}" && -n "$(git -C "$REPO" status --porcelain -- "$KIT")" ]]; then
  fail "$KIT has uncommitted changes. Commit them, or try them with KIT_REF=\$(git stash create)."
fi
COMMIT="$(git -C "$REPO" rev-parse --verify "${KIT_REF:-HEAD}^{commit}")"
SHORT="$(git -C "$REPO" rev-parse --short=12 "$COMMIT")"

WORK="$(mktemp -d)"
trap 'rm -rf -- "$WORK"' EXIT
TAR="$WORK/kit.tar"

# Line endings and file modes come from the commit, never from local git settings: Git for
# Windows converts to CRLF by default, and a script with CR in it does not run on the unit.
ARCHIVE=(git -C "$REPO" -c core.autocrlf=false -c core.eol=lf -c tar.umask=0022 archive --format=tar)
mkdir "$WORK/x"
if ! "${ARCHIVE[@]}" --add-virtual-file="$KIT/KIT_REV:$COMMIT" -o "$TAR" "$COMMIT" "$KIT" 2>/dev/null \
  || ! tar -xf "$TAR" -C "$WORK/x" || [[ ! -f "$WORK/x/$KIT/KIT_REV" ]]; then
  # --add-virtual-file needs git 2.39, and git versions differ on where it lands. A real file
  # takes the last --prefix given before it; the tracked files take the last one overall.
  printf '%s' "$COMMIT" > "$WORK/KIT_REV"
  "${ARCHIVE[@]}" --prefix="$KIT/" --add-file="$WORK/KIT_REV" --prefix= -o "$TAR" "$COMMIT" "$KIT"
  rm -rf "$WORK/x"; mkdir "$WORK/x"
  tar -xf "$TAR" -C "$WORK/x"
fi

# Self-checks on the exact bundle that will be copied. Without -U, grep in Git for Windows strips
# CR before matching and never finds one; elsewhere -U changes nothing.
CR=0; grep -rlIU $'\r' "$WORK/x" || CR=$?
[[ $CR -eq 1 ]] || fail "the kit contains CR line endings (listed above), or the check failed."
[[ "$(git -C "$REPO" get-tar-commit-id < "$TAR")" == "$COMMIT" ]] \
  || fail "the bundle does not name commit $COMMIT."
grep -Eq "^-rwxr-xr-x .* $KIT/setup\.sh\$" <<< "$(tar -tvf "$TAR")" \
  || fail "setup.sh is not executable (0755) in the bundle."
[[ "$(cat "$WORK/x/$KIT/KIT_REV")" == "$COMMIT" ]] || fail "KIT_REV does not hold $COMMIT."

# macOS has shasum but no sha256sum.
if command -v sha256sum > /dev/null; then read -r SUM _ < <(sha256sum "$TAR")
else read -r SUM _ < <(shasum -a 256 "$TAR"); fi
echo "Kit commit: $COMMIT"
echo "Kit sha256: $SUM"
echo "Built with: $(git --version)"

if (( BUILD_ONLY )); then
  OUT="$REPO/dist/pi-kit"
  NAME="kinetofun-kit-$SHORT.tar"
  mkdir -p "$OUT"
  cp "$TAR" "$OUT/$NAME"
  printf '%s  %s\n' "$SUM" "$NAME" > "$OUT/$NAME.sha256"
  echo "Kit file: $OUT/$NAME"
  exit 0
fi

HOST="$1"; shift
SSH_OPTS=()
read -r -a SSH_OPTS <<< "${KF_SSH_OPTS:-}"
REMOTE_TAR="/dev/shm/kfkit-$COMMIT-$RANDOM$RANDOM.tar"

# Runs on the unit with the bundle, its checksum and the setup.sh arguments. The traps remove the
# bundle and the unpacked kit however the run ends.
REMOTE="$(cat <<'SH'
set -eu; kit=$1; sum=$2; shift 2; dir=""
trap 'rm -rf -- "$kit" ${dir:+"$dir"}' EXIT; trap 'exit 1' HUP INT TERM
printf '%s  %s\n' "$sum" "$kit" | sha256sum -c -
dir=$(mktemp -d -p /dev/shm kfkit.XXXXXX)
tar -xf "$kit" -C "$dir" --strip-components=2 --no-same-owner
sudo bash "$dir/setup.sh" "$@"
SH
)"
# Joined into one line, so the quoting below stays plain backslashes that any login shell reads.
CMD="bash -c $(printf '%q' "${REMOTE//$'\n'/; }") install-unit $(printf '%q ' "$REMOTE_TAR" "$SUM" "$@")"

# A terminal lets sudo ask for the password; without one the unit's sudo must not need it.
TTY=()
if [[ -t 0 ]]; then TTY=(-t); fi
MSYS_NO_PATHCONV=1 scp -q ${SSH_OPTS[@]+"${SSH_OPTS[@]}"} "$TAR" "$HOST:$REMOTE_TAR"
# CMD is quoted for the unit's shell on purpose.
# shellcheck disable=SC2029
MSYS_NO_PATHCONV=1 ssh ${TTY[@]+"${TTY[@]}"} ${SSH_OPTS[@]+"${SSH_OPTS[@]}"} "$HOST" "$CMD"
echo "Installed kit $SHORT on $HOST."
