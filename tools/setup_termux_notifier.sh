#!/data/data/com.termux/files/usr/bin/bash
set -e
pkg update -y
pkg install -y python termux-api
curl -fsSL https://raw.githubusercontent.com/naksh-07/VibeTv/vibetv-mobile/tools/termux_vibetv_notifier.py -o ~/termux_vibetv_notifier.py
chmod +x ~/termux_vibetv_notifier.py
pkill -f termux_vibetv_notifier.py || true
nohup python ~/termux_vibetv_notifier.py > ~/vibetv_notifier.log 2>&1 &
echo "VibeTV Daily Top 5 Notifier running! Log: ~/vibetv_notifier.log"
