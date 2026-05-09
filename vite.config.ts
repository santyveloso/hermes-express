import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { spawn } from 'child_process'
import path from 'path'
import fs from 'fs'
import os from 'os'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Auto-start bridge.py alongside Vite dev server
    {
      name: 'bridge-server',
      configureServer() {
        let bridgeProcess: ReturnType<typeof spawn> | null = null
        let shuttingDown = false
        let restartTimer: NodeJS.Timeout | null = null

        const startBridge = () => {
          if (shuttingDown) return
          const bridgePath = path.resolve(__dirname, 'bridge.py')
          const outPath = path.resolve(__dirname, 'bridge.log')
          const out = fs.openSync(outPath, 'a')
          // Try Hermes Agent venv first, then fall back to system python3
          const pythonPaths = [
            path.resolve(os.homedir(), 'hermes-data/hermes-agent/venv/bin/python3'),
            path.resolve(os.homedir(), 'hermes-data/venv/bin/python3'),
            'python3',
            'python',
          ]
          const venvPython = pythonPaths.find(p => {
            if (p === 'python3' || p === 'python') return true // always try system python
            try { fs.accessSync(p, fs.constants.X_OK); return true } catch { return false }
          }) ?? 'python3'
          console.log(`[bridge] Using Python: ${venvPython}`)
          bridgeProcess = spawn(venvPython, [bridgePath], {
            stdio: ['ignore', out, out],
            detached: false,
          })
          bridgeProcess.on('error', (err) => {
            console.error('[bridge] Failed to start:', err.message)
          })
          bridgeProcess.on('exit', (code, signal) => {
            bridgeProcess = null
            if (!shuttingDown) {
              console.warn(`[bridge] Exited (${code ?? signal ?? 'unknown'}), restarting in 2s...`)
              restartTimer = setTimeout(startBridge, 2000)
            }
          })
        }

        startBridge()

        const stopBridge = () => {
          shuttingDown = true
          if (restartTimer) clearTimeout(restartTimer)
          if (bridgeProcess && !bridgeProcess.killed) {
            bridgeProcess.kill('SIGTERM')
          }
        }

        // Clean up on Vite shutdown only. If the bridge dies while Vite stays up,
        // always restart it — otherwise the UI keeps running but /bridge is dead.
        process.once('exit', stopBridge)
        process.once('SIGINT', () => { stopBridge(); process.exit(130) })
        process.once('SIGTERM', () => { stopBridge(); process.exit(143) })
      },
    },
  ],
  server: {
    port: 5173,
    // Use polling for WSL file system stability — prevents random full reloads
    watch: {
      usePolling: true,
      interval: 100,
    },
    hmr: {
      // Don't show HMR error overlay (can cause confusion with full reloads)
      overlay: false,
    },
    proxy: {
      '/api': {
        target: 'http://localhost:8642',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
      // Bridge endpoints (tasks, agents) → companion server on :8643
      '/bridge': {
        target: 'http://localhost:8643',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/bridge/, ''),
      },
    },
  },
})
