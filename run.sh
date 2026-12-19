#!/usr/bin/env bash
source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"; nvm use 22 && cd "$(dirname "$0")" && npm start
