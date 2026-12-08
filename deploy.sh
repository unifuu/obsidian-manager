#!/usr/bin/env bash

set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
vault_config="$script_dir/.vault-path"
configured_vault=""
if [[ -f "$vault_config" ]]; then configured_vault="$(< "$vault_config")"; fi
vault_dir="${OBSIDIAN_VAULT:-$configured_vault}"

if [[ -z "$vault_dir" || ! -d "$vault_dir/.obsidian" ]]; then
	echo "Set a valid vault path in .vault-path or OBSIDIAN_VAULT." >&2
	exit 1
fi

cd "$script_dir"
npm run build
plugin_dir="$vault_dir/.obsidian/plugins/obsidian-manager"
mkdir -p "$plugin_dir"
cp -p main.js manifest.json styles.css "$plugin_dir/"
if [[ "$(uname -s)" == Darwin ]]; then
  ditto "build/Manager Calendar.app" "$plugin_dir/Manager Calendar.app"
fi
mkdir -p "$plugin_dir/config"
cp -p config/organizer-rules.json "$plugin_dir/config/"
if [[ ! -f "$plugin_dir/config/text-normalization-rules.json" ]]; then
	cp -p config/text-normalization-rules.json "$plugin_dir/config/"
fi
echo "Deployed Obsidian Manager to: $plugin_dir"
