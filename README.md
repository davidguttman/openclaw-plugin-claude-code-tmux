# openclaw-plugin-claude-code-tmux

OpenClaw plugin providing native tools for interacting with Claude Code running in tmux sessions.

## Problem

When sending text to Claude Code via tmux, bracketed paste mode causes text to appear as `[Pasted text #...]` without being processed. Claude Code waits for Enter, which often isn't sent, causing sessions to hang indefinitely.

## Solution

This plugin provides tools that handle all tmux mechanics internally, including automatic Enter key handling and verification that Claude Code started processing.

## Tools

- **`claude_code_send(session, task)`** — Send a task to Claude Code. Handles Enter automatically and verifies processing started.
- **`claude_code_status(session)`** — Check session status (PROCESSING/STUCK/IDLE). Auto-fixes stuck sessions.
- **`claude_code_list()`** — List all Claude Code tmux sessions with their status.
- **`claude_code_capture(session, lines?)`** — Capture recent output from a session.

## Installation

1. Clone to your plugins directory:
   ```bash
   git clone https://github.com/foxbarrington/openclaw-plugin-claude-code-tmux ~/clawd/plugins/claude-code-tmux
   ```

2. Add to OpenClaw config (`~/.openclaw/openclaw.json`):
   ```json
   {
     "plugins": {
       "load": {
         "paths": ["~/clawd/plugins/claude-code-tmux"]
       },
       "entries": {
         "claude-code-tmux": {
           "enabled": true
         }
       }
     },
     "tools": {
       "alsoAllow": ["claude_code_send", "claude_code_status", "claude_code_list", "claude_code_capture"]
     }
   }
   ```

3. Restart OpenClaw gateway

## License

MIT
