#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 EC2 instance for PaperSpeedrun.
# Copy it over and run it as the default `ubuntu` user (it uses sudo):
#   scp deploy/bootstrap.sh ubuntu@<ip>:  &&  ssh ubuntu@<ip> bash bootstrap.sh
#
# Installs Docker Engine + Compose, caps container log size, adds a 4 GB swap
# file, and makes a read-only deploy key for cloning the private repo.
# Safe to run again: each step skips itself if already done.
set -euo pipefail

if [[ $(id -u) -eq 0 ]]; then
  echo "Run this as the ubuntu user, not root (it calls sudo itself)." >&2
  exit 1
fi
. /etc/os-release
if [[ "${ID}" != "ubuntu" ]]; then
  echo "This script is written for Ubuntu (found ${ID})." >&2
  exit 1
fi

# No prompts from apt, and wait (up to 5 min) for the apt lock: a fresh instance
# runs its automatic security updates on first boot.
export DEBIAN_FRONTEND=noninteractive
apt_get() { sudo -E apt-get -o DPkg::Lock::Timeout=300 "$@"; }

echo "== 1/4 Docker Engine and the Compose plugin (from Docker's apt repository)"
if ! command -v docker >/dev/null; then
  apt_get update -q
  apt_get install -yq ca-certificates curl git rsync
  sudo install -m 0755 -d /etc/apt/keyrings
  sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  sudo chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" |
    sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  apt_get update -q
  apt_get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
else
  echo "Docker already installed: $(docker --version)"
fi
sudo usermod -aG docker "${USER}"

echo "== 2/4 Container log rotation (10 MB x 3 files per container)"
if [[ ! -f /etc/docker/daemon.json ]]; then
  echo '{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }' |
    sudo tee /etc/docker/daemon.json >/dev/null
  sudo systemctl restart docker
else
  echo "/etc/docker/daemon.json exists; left as is"
fi

echo "== 3/4 4 GB swap file (headroom when narration and rendering overlap)"
if ! swapon --show | grep -q '^/swapfile'; then
  sudo fallocate -l 4G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null
  sudo swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  # Use swap only under real memory pressure.
  echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-paperspeedrun-swap.conf >/dev/null
  sudo sysctl -q -p /etc/sysctl.d/99-paperspeedrun-swap.conf
else
  echo "Swap already on"
fi
free -h

echo "== 4/4 Deploy key for GitHub (read-only access to this one repo)"
mkdir -p ~/.ssh && chmod 700 ~/.ssh
if [[ ! -f ~/.ssh/github_deploy ]]; then
  ssh-keygen -q -t ed25519 -N "" -f ~/.ssh/github_deploy -C "paperspeedrun-ec2-deploy"
fi
if ! grep -q 'github_deploy' ~/.ssh/config 2>/dev/null; then
  printf 'Host github.com\n  IdentityFile ~/.ssh/github_deploy\n  IdentitiesOnly yes\n' >>~/.ssh/config
  chmod 600 ~/.ssh/config
fi

cat <<MSG

Done. Next:
  1. Add this public key on GitHub: repo -> Settings -> Deploy keys -> Add deploy key
     (title "ec2", leave "Allow write access" unticked):

$(cat ~/.ssh/github_deploy.pub)

  2. Log out and back in (so the docker group applies), then continue with
     the runbook (deploy/RUNBOOK.md, step 5).
MSG
