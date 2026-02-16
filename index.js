// Claude Code Tmux Plugin
// Provides tools for interacting with Claude Code running in tmux sessions.
// Handles the Enter key issue automatically.

import { execSync, exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

// Helper: run tmux command
async function tmux(args) {
  try {
    const { stdout } = await execAsync(`tmux ${args}`, { timeout: 10000 });
    return stdout;
  } catch (err) {
    if (err.stderr?.includes("no server running")) {
      return null;
    }
    throw err;
  }
}

// Helper: capture pane output
async function capturePane(session, lines = 50) {
  try {
    const output = await tmux(`capture-pane -p -t "${session}" -S -${lines}`);
    return output || "";
  } catch {
    return "";
  }
}

// Helper: check if Claude Code is processing
function isProcessing(paneOutput) {
  return /esc to (interrupt|cancel)|● |✢ |Infusing|Reading|Searching|Thinking/.test(paneOutput);
}

// Helper: check if stuck on pasted text
function isStuck(paneOutput) {
  return /\[Pasted text #/.test(paneOutput);
}

export default function (api) {
  // Tool: Send task to Claude Code
  api.registerTool({
    name: "claude_code_send",
    description: "Send a task to Claude Code running in a tmux session. Handles Enter key automatically and verifies processing started. Use this instead of raw tmux commands.",
    parameters: {
      type: "object",
      properties: {
        session: { 
          type: "string", 
          description: "Tmux session name (e.g., cli-client-t1234567890)" 
        },
        task: { 
          type: "string", 
          description: "Task/prompt to send to Claude Code" 
        },
      },
      required: ["session", "task"],
    },
    async execute(_id, { session, task }) {
      try {
        // Verify session exists
        const sessions = await tmux("list-sessions -F '#{session_name}'");
        if (!sessions?.includes(session)) {
          return {
            content: [{ type: "text", text: `Error: Session "${session}" not found. Available sessions:\n${sessions || "none"}` }],
            isError: true,
          };
        }

        // Send the task text (JSON.stringify escapes special chars)
        await tmux(`send-keys -t "${session}" -l -- ${JSON.stringify(task)}`);
        
        // Send Enter
        await tmux(`send-keys -t "${session}" Enter`);
        
        // Wait and verify
        const maxAttempts = 5;
        for (let i = 0; i < maxAttempts; i++) {
          await new Promise(r => setTimeout(r, 2000));
          const pane = await capturePane(session, 30);
          
          if (isProcessing(pane)) {
            return {
              content: [{ type: "text", text: `✓ Task sent to ${session}. Claude Code is processing.` }],
            };
          }
          
          if (isStuck(pane)) {
            // Still stuck, send Enter again
            await tmux(`send-keys -t "${session}" Enter`);
            continue;
          }
        }
        
        // Final check
        const finalPane = await capturePane(session, 30);
        if (isProcessing(finalPane)) {
          return {
            content: [{ type: "text", text: `✓ Task sent to ${session}. Claude Code is processing.` }],
          };
        }
        
        return {
          content: [{ 
            type: "text", 
            text: `⚠ Task sent to ${session} but could not confirm processing started.\n\nLast output:\n${finalPane.slice(-500)}` 
          }],
        };
      } catch (err) {
        return {
          content: [{ type: "text", text: `Error: ${err.message}` }],
          isError: true,
        };
      }
    },
  });

  // Tool: Check Claude Code status
  api.registerTool({
    name: "claude_code_status",
    description: "Check the status of a Claude Code tmux session (processing, stuck, or idle)",
    parameters: {
      type: "object",
      properties: {
        session: { 
          type: "string", 
          description: "Tmux session name" 
        },
      },
      required: ["session"],
    },
    async execute(_id, { session }) {
      try {
        const pane = await capturePane(session, 40);
        
        if (!pane) {
          return {
            content: [{ type: "text", text: `Session "${session}" not found or empty` }],
            isError: true,
          };
        }
        
        let status;
        if (isStuck(pane)) {
          status = "⚠️ STUCK - waiting for Enter (sending now...)";
          // Auto-fix stuck sessions
          await tmux(`send-keys -t "${session}" Enter`);
        } else if (isProcessing(pane)) {
          status = "✓ PROCESSING - Claude Code is working";
        } else if (/❯\s*$/.test(pane)) {
          status = "⏸ IDLE - waiting for input";
        } else {
          status = "? UNKNOWN";
        }
        
        return {
          content: [{ type: "text", text: `Status: ${status}\n\nRecent output:\n${pane.slice(-1000)}` }],
        };
      } catch (err) {
        return {
          content: [{ type: "text", text: `Error: ${err.message}` }],
          isError: true,
        };
      }
    },
  });

  // Tool: List Claude Code sessions
  api.registerTool({
    name: "claude_code_list",
    description: "List all tmux sessions that appear to be running Claude Code",
    parameters: {
      type: "object",
      properties: {},
    },
    async execute() {
      try {
        const sessionsRaw = await tmux("list-sessions -F '#{session_name}'");
        if (!sessionsRaw) {
          return {
            content: [{ type: "text", text: "No tmux sessions found" }],
          };
        }
        
        const sessions = sessionsRaw.trim().split("\n");
        const claudeSessions = [];
        
        for (const session of sessions) {
          const pane = await capturePane(session, 20);
          if (/bypass permissions|esc to interrupt|claude|❯/.test(pane)) {
            let status = "idle";
            if (isStuck(pane)) {
              status = "⚠️ STUCK";
              // Auto-fix
              await tmux(`send-keys -t "${session}" Enter`);
            } else if (isProcessing(pane)) {
              status = "processing";
            }
            claudeSessions.push({ session, status });
          }
        }
        
        if (claudeSessions.length === 0) {
          return {
            content: [{ type: "text", text: "No Claude Code sessions found" }],
          };
        }
        
        const list = claudeSessions.map(s => `- ${s.session}: ${s.status}`).join("\n");
        return {
          content: [{ type: "text", text: `Claude Code sessions:\n${list}` }],
        };
      } catch (err) {
        return {
          content: [{ type: "text", text: `Error: ${err.message}` }],
          isError: true,
        };
      }
    },
  });

  // Tool: Capture Claude Code output
  api.registerTool({
    name: "claude_code_capture",
    description: "Capture recent output from a Claude Code tmux session",
    parameters: {
      type: "object",
      properties: {
        session: { 
          type: "string", 
          description: "Tmux session name" 
        },
        lines: { 
          type: "number", 
          description: "Number of lines to capture (default 50)" 
        },
      },
      required: ["session"],
    },
    async execute(_id, { session, lines = 50 }) {
      try {
        const pane = await capturePane(session, lines);
        
        if (!pane) {
          return {
            content: [{ type: "text", text: `Session "${session}" not found or empty` }],
            isError: true,
          };
        }
        
        // Auto-fix if stuck
        if (isStuck(pane)) {
          await tmux(`send-keys -t "${session}" Enter`);
        }
        
        return {
          content: [{ type: "text", text: pane }],
        };
      } catch (err) {
        return {
          content: [{ type: "text", text: `Error: ${err.message}` }],
          isError: true,
        };
      }
    },
  });
}
