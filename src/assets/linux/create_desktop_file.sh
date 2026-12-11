set -e
WORKING_DIR=$(pwd)
THIS_PATH=$(readlink -f "$0")
cd "$(dirname "$THIS_PATH")"
FULL_PATH=$(pwd)
cd "$WORKING_DIR"

ESCAPED_PATH=$(printf '%s' "$FULL_PATH" | sed 's/\\/\\\\\\\\/g; s/"/\\"/g; s/[$`]/\\\\&/g')

cat <<EOS > com.Mattermost.Desktop.desktop
[Desktop Entry]
Name=Mattermost
Comment=Mattermost Desktop application for Linux
Exec="${ESCAPED_PATH}/com.Mattermost.Desktop" %U
Terminal=false
Type=Application
MimeType=x-scheme-handler/mattermost
Icon="${FULL_PATH}/app_icon.png"
Categories=Network;InstantMessaging;
StartupWMClass=com.Mattermost.Desktop
EOS
chmod +x com.Mattermost.Desktop.desktop

