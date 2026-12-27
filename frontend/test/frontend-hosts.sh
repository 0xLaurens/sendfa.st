#!/usr/bin/env bash
set -eu

get() {
    curl --silent --show-error --fail -H "Host: $1" "http://127.0.0.1:${PORT:-8793}$2" "${@:3}"
}

marketing=$(get sendfa.st /)
[[ $marketing == *'href="/send"'* && $marketing != *'LandingFileZone'* ]]
[[ $(get sendfa.st:8793 /send -o /dev/null -w '%{http_code} %{redirect_url}') == \
    '308 http://app.sendfa.st:8793/' ]]
[[ $(get localhost /send) == *LandingFileZone* ]]
app=$(get app.sendfa.st / -i)
grep -iq '^x-robots-tag: noindex' <<< "$app"
[[ $app == *LandingFileZone* ]]
[[ $(get app.sendfa.st /robots.txt) == $'User-agent: *\nDisallow: /' ]]
[[ $(get sendfa.st /robots.txt) == *'Allow: /'* ]]
[[ $(get sendfa.st '/r/test?via=invite' -o /dev/null -w '%{http_code} %{redirect_url}') == \
    '308 https://app.sendfa.st/r/test?via=invite' ]]
[[ $(get app.sendfa.st /r/test) == *FileReceiver* ]]
if get sendfa.st / -I | grep -iq '^x-robots-tag: noindex'; then exit 1; fi
